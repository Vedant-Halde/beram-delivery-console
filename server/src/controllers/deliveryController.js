
const prisma = require("../config/prisma");
const deliveryService = require("../services/deliveryService");

// Assign Delivery (Admin only)
const createDeliveryAssignment = async (req, res) => {
    try {
        const { orderId } = req.body;

        if (!orderId) {
            return res.status(400).json({
                status: "error",
                message: "Order ID is required"
            });
        }

        const result = await deliveryService.assignDelivery(orderId);

        return res.status(201).json({
            status: "success",
            message: "Delivery assigned successfully",
            ...result
        });

    } catch (error) {
        console.error("Delivery assignment error:", error);

        return res.status(error.statusCode || 500).json({
            status: "error",
            message: error.statusCode
                ? error.message
                : "Failed to assign delivery"
        });
    }
};


// Get All Deliveries
const getAllDeliveries = async (req, res) => {
    try {
        const isAdmin = req.user.role === "ADMIN";

        const deliveries = await prisma.delivery.findMany({
            where: isAdmin
                ? {}
                : {
                    rider: {
                        userId: req.user.id
                    }
                },
            include: {
                order: true,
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
            },
            orderBy: {
                createdAt: "desc"
            }
        });

        return res.status(200).json({
            status: "success",
            count: deliveries.length,
            deliveries
        });

    } catch (error) {
        console.error("Get deliveries error:", error);

        return res.status(500).json({
            status: "error",
            message: "Failed to fetch deliveries"
        });
    }
};


// Get Delivery By ID
const getDeliveryById = async (req, res) => {
    try {
        const { id } = req.params;

        const delivery = await prisma.delivery.findUnique({
            where: { id },
            include: {
                order: true,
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
        });

        if (!delivery) {
            return res.status(404).json({
                status: "error",
                message: "Delivery not found"
            });
        }

        if (
            req.user.role === "RIDER" &&
            delivery.rider?.userId !== req.user.id
        ) {
            return res.status(403).json({
                status: "error",
                message: "You are not authorized to view this delivery"
            });
        }

        return res.status(200).json({
            status: "success",
            delivery
        });

    } catch (error) {
        console.error("Get delivery error:", error);

        return res.status(500).json({
            status: "error",
            message: "Failed to fetch delivery details"
        });
    }
};


// Accept Delivery (Assigned Rider only)
const acceptDelivery = async (req, res) => {
    try {
        const { id } = req.params;

        const result = await prisma.$transaction(async (tx) => {
            const delivery = await tx.delivery.findUnique({
                where: { id },
                include: {
                    rider: true
                }
            });

            if (!delivery) {
                const error = new Error("Delivery not found");
                error.statusCode = 404;
                throw error;
            }

            if (!delivery.rider || delivery.rider.userId !== req.user.id) {
                const error = new Error(
                    "This delivery is not assigned to you"
                );
                error.statusCode = 403;
                throw error;
            }

            if (delivery.status !== "ASSIGNED") {
                const error = new Error(
                    "Only assigned deliveries can be accepted"
                );
                error.statusCode = 400;
                throw error;
            }

            return tx.delivery.update({
                where: { id },
                data: {
                    status: "ACCEPTED",
                    acceptedAt: new Date()
                },
                include: {
                    order: true,
                    rider: true
                }
            });
        });

        return res.status(200).json({
            status: "success",
            message: "Delivery accepted successfully",
            delivery: result
        });

    } catch (error) {
        console.error("Accept delivery error:", error);

        return res.status(error.statusCode || 500).json({
            status: "error",
            message: error.statusCode
                ? error.message
                : "Failed to accept delivery"
        });
    }
};


// Update Delivery Status
const updateDeliveryStatus = async (req, res) => {
    try {
        const { id } = req.params;
        const { status, note } = req.body;

        const transitions = {
            ASSIGNED: ["ACCEPTED", "CANCELLED"],
            ACCEPTED: ["PICKED_UP", "FAILED", "CANCELLED"],
            PICKED_UP: ["IN_TRANSIT", "FAILED"],
            IN_TRANSIT: ["DELIVERED", "FAILED"],
            DELIVERED: [],
            FAILED: [],
            CANCELLED: []
        };

        const validStatuses = [
            "PICKED_UP",
            "IN_TRANSIT",
            "DELIVERED",
            "FAILED",
            "CANCELLED"
        ];

        if (!validStatuses.includes(status)) {
            return res.status(400).json({
                status: "error",
                message: "Invalid delivery status"
            });
        }

        if (
            req.user.role === "RIDER" &&
            status === "CANCELLED"
        ) {
            return res.status(403).json({
                status: "error",
                message: "Riders cannot cancel deliveries"
            });
        }

        const result = await prisma.$transaction(async (tx) => {
            const delivery = await tx.delivery.findUnique({
                where: { id },
                include: {
                    rider: true,
                    order: true
                }
            });

            if (!delivery) {
                const error = new Error("Delivery not found");
                error.statusCode = 404;
                throw error;
            }

            if (
                req.user.role === "RIDER" &&
                delivery.rider?.userId !== req.user.id
            ) {
                const error = new Error(
                    "You are not authorized to update this delivery"
                );
                error.statusCode = 403;
                throw error;
            }

            if (!transitions[delivery.status]?.includes(status)) {
                const error = new Error(
                    `Cannot change delivery status from ${delivery.status} to ${status}`
                );
                error.statusCode = 400;
                throw error;
            }

            const timestamps = {
                PICKED_UP: { pickedUpAt: new Date() },
                DELIVERED: { deliveredAt: new Date() }
            };

            const updatedDelivery = await tx.delivery.update({
                where: { id },
                data: {
                    status,
                    ...(timestamps[status] || {})
                },
                include: {
                    order: true,
                    rider: true
                }
            });

            const orderStatusMap = {
                PICKED_UP: "PICKED_UP",
                IN_TRANSIT: "OUT_FOR_DELIVERY",
                DELIVERED: "DELIVERED"
            };

            const orderStatus = orderStatusMap[status];

            if (orderStatus && delivery.order.status !== orderStatus) {
                await tx.order.update({
                    where: { id: delivery.orderId },
                    data: { status: orderStatus }
                });

                await tx.orderStatusHistory.create({
                    data: {
                        orderId: delivery.orderId,
                        status: orderStatus,
                        changedById: req.user.id,
                        note: note?.trim() ||
                            `Order status updated through delivery ${status}`
                    }
                });
            }

            if (["DELIVERED", "FAILED", "CANCELLED"].includes(status)) {
                const remainingActive = await tx.delivery.count({
                    where: {
                        riderId: delivery.riderId,
                        id: { not: id },
                        status: {
                            in: [
                                "ASSIGNED",
                                "ACCEPTED",
                                "PICKED_UP",
                                "IN_TRANSIT"
                            ]
                        }
                    }
                });

                await tx.rider.update({
                    where: { id: delivery.riderId },
                    data: {
                        isAvailable: remainingActive < 2
                    }
                });
            }

            return updatedDelivery;
        });

        return res.status(200).json({
            status: "success",
            message: "Delivery status updated successfully",
            delivery: result
        });

    } catch (error) {
        console.error("Update delivery status error:", error);

        return res.status(error.statusCode || 500).json({
            status: "error",
            message: error.statusCode
                ? error.message
                : "Failed to update delivery status"
        });
    }
};


module.exports = {
    createDeliveryAssignment,
    getAllDeliveries,
    getDeliveryById,
    acceptDelivery,
    updateDeliveryStatus
};
