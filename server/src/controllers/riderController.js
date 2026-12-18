
const bcrypt = require("bcryptjs");
const prisma = require("../config/prisma");
const { getIO } = require("../sockets/socket");

const ACTIVE_DELIVERY_STATUSES = [
    "ASSIGNED",
    "ACCEPTED",
    "PICKED_UP",
    "IN_TRANSIT"
];

const createRider = async (req, res) => {
    try {
        const {
            name,
            email,
            password,
            phone,
            vehicleType,
            vehicleNumber
        } = req.body;

        if (
            typeof name !== "string" ||
            !name.trim() ||
            typeof email !== "string" ||
            !email.trim() ||
            typeof password !== "string" ||
            !password
        ) {
            return res.status(400).json({
                status: "error",
                message: "Name, email and password are required"
            });
        }

        if (password.length < 8) {
            return res.status(400).json({
                status: "error",
                message: "Password must be at least 8 characters"
            });
        }

        const normalizedEmail = email.trim().toLowerCase();

        const existingUser = await prisma.user.findUnique({
            where: { email: normalizedEmail }
        });

        if (existingUser) {
            return res.status(409).json({
                status: "error",
                message: "Email already registered"
            });
        }

        const passwordHash = await bcrypt.hash(password, 12);

        const user = await prisma.user.create({
            data: {
                name: name.trim(),
                email: normalizedEmail,
                passwordHash,
                phone: typeof phone === "string" ? phone.trim() || null : null,
                role: "RIDER",
                isActive: true,
                rider: {
                    create: {
                        vehicleType:
                            typeof vehicleType === "string"
                                ? vehicleType.trim() || null
                                : null,
                        vehicleNumber:
                            typeof vehicleNumber === "string"
                                ? vehicleNumber.trim() || null
                                : null
                    }
                }
            },
            include: {
                rider: true
            }
        });

        return res.status(201).json({
            status: "success",
            message: "Rider account created successfully",
            rider: {
                id: user.id,
                name: user.name,
                email: user.email,
                phone: user.phone,
                role: user.role,
                isActive: user.isActive,
                riderId: user.rider.id,
                vehicleType: user.rider.vehicleType,
                vehicleNumber: user.rider.vehicleNumber,
                isAvailable: user.rider.isAvailable
            }
        });

    } catch (error) {
        console.error("Create rider error:", error);

        return res.status(500).json({
            status: "error",
            message: "Failed to create rider account"
        });
    }
};

const getAllRiders = async (req, res) => {
    try {
        const riders = await prisma.rider.findMany({
            include: {
                user: {
                    select: {
                        id: true,
                        name: true,
                        email: true,
                        phone: true,
                        role: true,
                        isActive: true,
                        createdAt: true
                    }
                },
                _count: {
                    select: {
                        deliveries: {
                            where: {
                                status: {
                                    in: ACTIVE_DELIVERY_STATUSES
                                }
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
            count: riders.length,
            riders
        });

    } catch (error) {
        console.error("Get riders error:", error);

        return res.status(500).json({
            status: "error",
            message: "Failed to fetch riders"
        });
    }
};

const getRiderById = async (req, res) => {
    try {
        const { id } = req.params;

        const rider = await prisma.rider.findUnique({
            where: { id },
            include: {
                user: {
                    select: {
                        id: true,
                        name: true,
                        email: true,
                        phone: true,
                        role: true,
                        isActive: true,
                        createdAt: true
                    }
                },
                deliveries: {
                    include: {
                        order: true
                    },
                    orderBy: {
                        createdAt: "desc"
                    }
                }
            }
        });

        if (!rider) {
            return res.status(404).json({
                status: "error",
                message: "Rider not found"
            });
        }

        return res.status(200).json({
            status: "success",
            rider
        });

    } catch (error) {
        console.error("Get rider error:", error);

        return res.status(500).json({
            status: "error",
            message: "Failed to fetch rider details"
        });
    }
};

// Rider updates only their own GPS location.
const updateMyLocation = async (req, res) => {
    try {
        const { latitude, longitude } = req.body;
        const riderId = req.user.riderId;

        if (!riderId) {
            return res.status(404).json({
                status: "error",
                message: "Rider profile not found"
            });
        }

        if (
            typeof latitude !== "number" ||
            typeof longitude !== "number" ||
            !Number.isFinite(latitude) ||
            !Number.isFinite(longitude) ||
            latitude < -90 ||
            latitude > 90 ||
            longitude < -180 ||
            longitude > 180
        ) {
            return res.status(400).json({
                status: "error",
                message: "Valid latitude and longitude are required"
            });
        }

        const rider = await prisma.rider.update({
            where: {
                id: riderId,
                userId: req.user.id
            },
            data: {
                currentLatitude: latitude,
                currentLongitude: longitude
            },
            select: {
                id: true,
                currentLatitude: true,
                currentLongitude: true,
                updatedAt: true,
                user: {
                    select: {
                        id: true,
                        name: true
                    }
                }
            }
        });

        const location = {
            riderId: rider.id,
            userId: rider.user.id,
            name: rider.user.name,
            latitude: rider.currentLatitude,
            longitude: rider.currentLongitude,
            updatedAt: rider.updatedAt
        };

        getIO().to("role:ADMIN").emit("location:updated", location);

        return res.status(200).json({
            status: "success",
            message: "Location updated successfully",
            location
        });

    } catch (error) {
        console.error("Update rider location error:", error);

        if (error.code === "P2025") {
            return res.status(404).json({
                status: "error",
                message: "Rider profile not found"
            });
        }

        return res.status(500).json({
            status: "error",
            message: "Failed to update rider location"
        });
    }
};

const updateRiderAvailability = async (req, res) => {
    try {
        const { id } = req.params;
        const { isAvailable } = req.body;

        if (typeof isAvailable !== "boolean") {
            return res.status(400).json({
                status: "error",
                message: "isAvailable must be a boolean"
            });
        }

        const rider = await prisma.rider.findUnique({
            where: { id },
            include: {
                user: true
            }
        });

        if (!rider) {
            return res.status(404).json({
                status: "error",
                message: "Rider not found"
            });
        }

        if (isAvailable && !rider.user.isActive) {
            return res.status(400).json({
                status: "error",
                message: "An inactive rider cannot be made available"
            });
        }

        if (isAvailable) {
            const activeCount = await prisma.delivery.count({
                where: {
                    riderId: id,
                    status: {
                        in: ACTIVE_DELIVERY_STATUSES
                    }
                }
            });

            if (activeCount >= 2) {
                return res.status(409).json({
                    status: "error",
                    message: "Rider already has the maximum active deliveries"
                });
            }
        }

        const updatedRider = await prisma.rider.update({
            where: { id },
            data: { isAvailable }
        });

        return res.status(200).json({
            status: "success",
            message: "Rider availability updated",
            rider: updatedRider
        });

    } catch (error) {
        console.error("Update availability error:", error);

        return res.status(500).json({
            status: "error",
            message: "Failed to update rider availability"
        });
    }
};

const updateMyAvailability = async (req, res) => {
    try {
        const { isAvailable } = req.body;
        const riderId = req.user.riderId;

        if (typeof isAvailable !== "boolean") {
            return res.status(400).json({
                status: "error",
                message: "isAvailable must be a boolean"
            });
        }

        if (!riderId) {
            return res.status(404).json({
                status: "error",
                message: "Rider profile not found"
            });
        }

        if (isAvailable) {
            const activeCount = await prisma.delivery.count({
                where: {
                    riderId,
                    status: {
                        in: ACTIVE_DELIVERY_STATUSES
                    }
                }
            });

            if (activeCount >= 2) {
                return res.status(409).json({
                    status: "error",
                    message: "You already have the maximum active deliveries"
                });
            }
        }

        const updatedRider = await prisma.rider.update({
            where: {
                id: riderId,
                userId: req.user.id
            },
            data: {
                isAvailable
            }
        });

        return res.status(200).json({
            status: "success",
            message: "Your availability has been updated",
            rider: updatedRider
        });

    } catch (error) {
        console.error("Update my availability error:", error);

        if (error.code === "P2025") {
            return res.status(404).json({
                status: "error",
                message: "Rider profile not found"
            });
        }

        return res.status(500).json({
            status: "error",
            message: "Failed to update your availability"
        });
    }
};

const updateRiderStatus = async (req, res) => {
    try {
        const { id } = req.params;
        const { isActive } = req.body;

        if (typeof isActive !== "boolean") {
            return res.status(400).json({
                status: "error",
                message: "isActive must be a boolean"
            });
        }

        const rider = await prisma.rider.findUnique({
            where: { id }
        });

        if (!rider) {
            return res.status(404).json({
                status: "error",
                message: "Rider not found"
            });
        }

        const updatedUser = await prisma.$transaction(async (tx) => {
            const user = await tx.user.update({
                where: { id: rider.userId },
                data: { isActive }
            });

            if (!isActive) {
                await tx.rider.update({
                    where: { id },
                    data: { isAvailable: false }
                });
            }

            return user;
        });

        return res.status(200).json({
            status: "success",
            message: "Rider account status updated",
            rider: {
                id: rider.id,
                userId: updatedUser.id,
                name: updatedUser.name,
                email: updatedUser.email,
                isActive: updatedUser.isActive
            }
        });

    } catch (error) {
        console.error("Update rider status error:", error);

        return res.status(500).json({
            status: "error",
            message: "Failed to update rider status"
        });
    }
};

module.exports = {
    createRider,
    getAllRiders,
    getRiderById,
    updateRiderAvailability,
    updateMyAvailability,
    updateMyLocation,
    updateRiderStatus
};
