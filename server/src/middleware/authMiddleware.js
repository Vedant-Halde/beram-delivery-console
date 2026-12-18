
const jwt = require("jsonwebtoken");
const prisma = require("../config/prisma");

const authenticateToken = async (req, res, next) => {
    try {
        const authHeader = req.headers.authorization;

        if (!authHeader || !authHeader.startsWith("Bearer ")) {
            return res.status(401).json({
                status: "error",
                message: "Authentication token required"
            });
        }

        const token = authHeader.split(" ")[1];

        if (!token || !process.env.JWT_SECRET) {
            return res.status(401).json({
                status: "error",
                message: "Invalid authentication token"
            });
        }

        const decoded = jwt.verify(
            token,
            process.env.JWT_SECRET
        );

        const user = await prisma.user.findUnique({
            where: {
                id: decoded.userId
            },
            include: {
                rider: {
                    select: {
                        id: true
                    }
                }
            }
        });

        if (
            !user ||
            !user.isActive ||
            user.role !== decoded.role
        ) {
            return res.status(401).json({
                status: "error",
                message: "Invalid or inactive user"
            });
        }

        req.user = {
            id: user.id,
            name: user.name,
            email: user.email,
            role: user.role,
            riderId: user.rider?.id || null
        };

        next();

    } catch (error) {
        if (error.name === "JsonWebTokenError" ||
            error.name === "TokenExpiredError") {
            return res.status(401).json({
                status: "error",
                message: "Invalid or expired authentication token"
            });
        }

        console.error("Authentication error:", error);

        return res.status(500).json({
            status: "error",
            message: "Authentication service error"
        });
    }
};

const authorizeRoles = (...roles) => {
    return (req, res, next) => {
        if (!req.user || !roles.includes(req.user.role)) {
            return res.status(403).json({
                status: "error",
                message: "Access denied"
            });
        }

        next();
    };
};

module.exports = {
    authenticateToken,
    authorizeRoles
};
