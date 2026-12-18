
const prisma = require("../config/prisma");
const crypto = require("crypto");

const validStatuses = [
    "PENDING",
    "CONFIRMED",
    "PREPARING",
    "READY_FOR_PICKUP",
    "PICKED_UP",
    "OUT_FOR_DELIVERY",
    "DELIVERED",
    "CANCELLED"
];

const statusTransitions = {
    PENDING: ["CONFIRMED", "CANCELLED"],
    CONFIRMED: ["PREPARING", "CANCELLED"],
    PREPARING: ["READY_FOR_PICKUP", "CANCELLED"],
    READY_FOR_PICKUP: ["PICKED_UP", "CANCELLED"],
    PICKED_UP: ["OUT_FOR_DELIVERY", "CANCELLED"],
    OUT_FOR_DELIVERY: ["DELIVERED", "CANCELLED"],
    DELIVERED: [],
    CANCELLED: []
};


// Create Order (Admin only)
const createOrder = async (req, res) => {
    try {
        const {
            customerName,
            customerPhone,
            deliveryAddress,
            deliveryLatitude,
            deliveryLongitude,
            items,
            totalAmount,
            notes
        } = req.body;

        if (
            !customerName?.trim() ||
            !customerPhone?.trim() ||
            !deliveryAddress?.trim() ||
            !Array.isArray(items) ||
            items.length === 0 ||
            totalAmount === undefined
        ) {
            return res.status(400).json({
                status: "error",
                message: "Customer name, phone, address, items and total amount are required"
            });
        }

        const amount = Number(totalAmount);

        if (!Number.isFinite(amount) || amount < 0) {
            return res.status(400).json({
                status: "error",
                message: "Total amount must be a valid non-negative number"
            });
        }

        if (
            (deliveryLatitude !== undefined &&
                (typeof deliveryLatitude !== "number" ||
                    deliveryLatitude < -90 ||
                    deliveryLatitude > 90)) ||
            (deliveryLongitude !== undefined &&
                (typeof deliveryLongitude !== "number" ||
                    deliveryLongitude < -180 ||
                    deliveryLongitude > 180))
        ) {
            return res.status(400).json({
                status: "error",
                message: "Invalid delivery coordinates"
            });
        }

        const orderNumber =
            `ORD-${Date.now()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;

        const order = await prisma.$transaction(async (tx) => {
            const newOrder = await tx.order.create({
                data: {
                    orderNumber,
                    customerName: customerName.trim(),
                    customerPhone: customerPhone.trim(),
                    deliveryAddress: deliveryAddress.trim(),
                    deliveryLatitude: deliveryLatitude ?? null,
                    deliveryLongitude: deliveryLongitude ?? null,
                    items,
                    totalAmount: amount,
                    notes: notes?.trim() || null,
                    status: "PENDING"
                }
            });

            await tx.orderStatusHistory.create({
                data: {
                    orderId: newOrder.id,
                    status: "PENDING",
                    changedById: req.user.id,
                    note: "Order created"
                }
            });

            return newOrder;
        });

        return res.status(201).json({
            status: "success",
            message: "Order created successfully",
            order
        });

    } catch (error) {
        console.error("Create order error:", error);

        return res.status(500).json({
            status: "error",
            message: "Failed to create order"
        });
    }
};


// Get All Orders (Admin only)
const getAllOrders = async (req, res) => {
    try {
        const { status } = req.query;

        if (status && !validStatuses.includes(status)) {
            return res.status(400).json({
                status: "error",
                message: "Invalid order status"
            });
        }

        const orders = await prisma.order.findMany({
            where: status ? { status } : {},
            include: {
                delivery: {
                    include: {
                        rider: {
                            include: {
                                user: {
                                    select: {
                                        id: true,
                                        name: true,
                                        phone: true
                                    }
                                }
                            }
                        }
                    }
                }
            },
            orderBy: {
                createdAt: "desc"
            },
            take: 100
        });

        return res.status(200).json({
            status: "success",
            count: orders.length,
            orders
        });

    } catch (error) {
        console.error("Get orders error:", error);

        return res.status(500).json({
            status: "error",
            message: "Failed to fetch orders"
        });
    }
};


// Get Order By ID (Admin only)
const getOrderById = async (req, res) => {
    try {
        const { id } = req.params;

        const order = await prisma.order.findUnique({
            where: { id },
            include: {
                delivery: {
                    include: {
                        rider: {
                            include: {
                                user: {
                                    select: {
                                        id: true,
                                        name: true,
                                        email: true,
                                        phone: true
                                    }
                                }
                            }
                        }
                    }
                },
                statusHistory: {
                    include: {
                        changedBy: {
                            select: {
                                id: true,
                                name: true,
                                email: true
                            }
                        }
                    },
                    orderBy: {
                        createdAt: "asc"
                    }
                }
            }
        });

        if (!order) {
            return res.status(404).json({
                status: "error",
                message: "Order not found"
            });
        }

        return res.status(200).json({
            status: "success",
            order
        });

    } catch (error) {
        console.error("Get order error:", error);

        return res.status(500).json({
            status: "error",
            message: "Failed to fetch order details"
        });
    }
};


// Update Order Status (Admin only)
const updateOrderStatus = async (req, res) => {
    try {
        const { id } = req.params;
        const { status, note } = req.body;

        if (!validStatuses.includes(status)) {
            return res.status(400).json({
                status: "error",
                message: "Invalid order status"
            });
        }

        const order = await prisma.order.findUnique({
            where: { id }
        });

        if (!order) {
            return res.status(404).json({
                status: "error",
                message: "Order not found"
            });
        }

        if (!statusTransitions[order.status].includes(status)) {
            return res.status(400).json({
                status: "error",
                message: `Cannot change order status from ${order.status} to ${status}`
            });
        }

        const updatedOrder = await prisma.$transaction(async (tx) => {
            const updated = await tx.order.update({
                where: { id },
                data: { status }
            });

            await tx.orderStatusHistory.create({
                data: {
                    orderId: id,
                    status,
                    changedById: req.user.id,
                    note: note?.trim() || null
                }
            });

            return updated;
        });

        return res.status(200).json({
            status: "success",
            message: "Order status updated successfully",
            order: updatedOrder
        });

    } catch (error) {
        console.error("Update order status error:", error);

        return res.status(500).json({
            status: "error",
            message: "Failed to update order status"
        });
    }
};


// Get Order Status History (Admin only)
const getOrderHistory = async (req, res) => {
    try {
        const { id } = req.params;

        const order = await prisma.order.findUnique({
            where: { id },
            select: { id: true, orderNumber: true }
        });

        if (!order) {
            return res.status(404).json({
                status: "error",
                message: "Order not found"
            });
        }

        const history = await prisma.orderStatusHistory.findMany({
            where: { orderId: id },
            include: {
                changedBy: {
                    select: {
                        id: true,
                        name: true,
                        email: true
                    }
                }
            },
            orderBy: {
                createdAt: "asc"
            }
        });

        return res.status(200).json({
            status: "success",
            order,
            count: history.length,
            history
        });

    } catch (error) {
        console.error("Get order history error:", error);

        return res.status(500).json({
            status: "error",
            message: "Failed to fetch order history"
        });
    }
};


module.exports = {
    createOrder,
    getAllOrders,
    getOrderById,
    updateOrderStatus,
    getOrderHistory
};
