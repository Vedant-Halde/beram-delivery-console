
const { Server } = require("socket.io");
const socketAuth = require("./socketAuth");

let io;

const initializeSocket = (httpServer) => {
    io = new Server(httpServer, {
        cors: {
            origin: process.env.CLIENT_URL || "*",
            methods: ["GET", "POST", "PATCH"]
        }
    });

    io.use(socketAuth);

    io.on("connection", (socket) => {
        const { id, role } = socket.user;

        socket.join(`user:${id}`);
        socket.join(`role:${role}`);

        console.log(
            `${role} connected: ${id}`
        );

        socket.emit("connection:success", {
            message: "Connected to BERAM real-time server",
            userId: id,
            role
        });

        socket.on("disconnect", () => {
            console.log(`${role} disconnected: ${id}`);
        });
    });

    return io;
};

const getIO = () => {
    if (!io) {
        throw new Error("Socket.IO has not been initialized");
    }

    return io;
};

module.exports = {
    initializeSocket,
    getIO
};