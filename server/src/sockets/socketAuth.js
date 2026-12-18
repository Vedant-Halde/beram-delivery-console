
const jwt = require("jsonwebtoken");
const prisma = require("../config/prisma");

const socketAuth = async (socket, next) => {
    try {
        const token = socket.handshake.auth?.token;

        if (!token) {
            return next(new Error("Authentication token required"));
        }

        const decoded = jwt.verify(
            token,
            process.env.JWT_SECRET
        );

        const user = await prisma.user.findUnique({
            where: { id: decoded.userId }
        });

        if (
            !user ||
            !user.isActive ||
            user.role !== decoded.role
        ) {
            return next(new Error("Invalid or inactive user"));
        }

        socket.user = {
            id: user.id,
            name: user.name,
            role: user.role
        };

        next();

    } catch (error) {
        next(new Error("Invalid or expired authentication token"));
    }
};

module.exports = socketAuth;
