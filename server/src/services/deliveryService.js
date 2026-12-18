
const prisma = require("../config/prisma");
const { Prisma } = require("@prisma/client");
const calculateDistance = require("../utils/distance");

const MAX_ACTIVE_DELIVERIES = 2;

const ACTIVE_DELIVERY_STATUSES = [
    "ASSIGNED",
    "ACCEPTED",
    "PICKED_UP",
    "IN_TRANSIT"
];

const assignDelivery = async (orderId) => {
    let attempt = 0;
    const maxAttempts = 3;

    while (attempt < maxAttempts) {
        try {
            return await prisma.$transaction(
                async (tx) => {
                    const order = await tx.order.findUnique({
                        where: { id: orderId },
                        include: { delivery: true }
                    });

                    if (!order) {
                        const error = new Error("Order not found");
                        error.statusCode = 404;
                        throw error;
                    }

                    if (order.delivery) {
                        const error = new Error(
                            "A delivery already exists for this order"
                        );
                        error.statusCode = 409;
                        throw error;
                    }

                    if (order.status !== "READY_FOR_PICKUP") {
                        const error = new Error(
                            "Only orders ready for pickup can be assigned"
                        );
                        error.statusCode = 400;
                        throw error;
                    }

                    if (
                        order.deliveryLatitude === null ||
                        order.deliveryLongitude === null
                    ) {
                        const error = new Error(
                            "Order delivery coordinates are required"
                        );
                        error.statusCode = 400;
                        throw error;
                    }

                    const riders = await tx.rider.findMany({
                        where: {
                            isAvailable: true,
                            user: {
                                isActive: true,
                                role: "RIDER"
                            }
                        },
                        include: {
                            user: {
                                select: {
                                    id: true,
                                    name: true,
                                    email: true,
                                    phone: true,
                                    isActive: true
                                }
                            },
                            deliveries: {
                                where: {
                                    status: {
                                        in: ACTIVE_DELIVERY_STATUSES
                                    }
                                },
                                select: {
                                    id: true,
                                    status: true
                                }
                            }
                        }
                    });

                    const eligibleRiders = riders
                        .filter((rider) => {
                            return (
                                rider.currentLatitude !== null &&
                                rider.currentLongitude !== null &&
                                rider.deliveries.length <
                                    MAX_ACTIVE_DELIVERIES
                            );
                        })
                        .map((rider) => ({
                            ...rider,
                            distance: calculateDistance(
                                rider.currentLatitude,
                                rider.currentLongitude,
                                order.deliveryLatitude,
                                order.deliveryLongitude
                            )
                        }))
                        .sort((a, b) => a.distance - b.distance);

                    if (eligibleRiders.length === 0) {
                        const error = new Error(
                            "No eligible available riders found"
                        );
                        error.statusCode = 409;
                        throw error;
                    }

                    const selectedRider = eligibleRiders[0];

                    const delivery = await tx.delivery.create({
                        data: {
                            orderId: order.id,
                            riderId: selectedRider.id,
                            status: "ASSIGNED",
                            assignedAt: new Date()
                        },
                        include: {
                            order: true,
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
                    });

                    const activeCount =
                        selectedRider.deliveries.length + 1;

                    await tx.rider.update({
                        where: { id: selectedRider.id },
                        data: {
                            isAvailable:
                                activeCount < MAX_ACTIVE_DELIVERIES
                        }
                    });

                    return {
                        delivery,
                        assignedRider: {
                            id: selectedRider.id,
                            name: selectedRider.user.name,
                            distanceKm: Number(
                                selectedRider.distance.toFixed(2)
                            ),
                            activeDeliveries: activeCount
                        }
                    };
                },
                {
                    isolationLevel:
                        Prisma.TransactionIsolationLevel.Serializable
                }
            );
        } catch (error) {
            if (error.code === "P2034" && attempt < maxAttempts - 1) {
                attempt++;
                continue;
            }

            throw error;
        }
    }
};

module.exports = {
    assignDelivery,
    ACTIVE_DELIVERY_STATUSES,
    MAX_ACTIVE_DELIVERIES
};
