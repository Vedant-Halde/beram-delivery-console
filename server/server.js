
require("dotenv").config();

const express = require("express");
const cors = require("cors");
const http = require("http");

const prisma = require("./src/config/prisma");

const authRoutes = require("./src/routes/authRoutes");
const riderRoutes = require("./src/routes/riderRoutes");
const orderRoutes = require("./src/routes/orderRoutes");
const deliveryRoutes = require("./src/routes/deliveryRoutes");

const {
    initializeSocket
} = require("./src/sockets/socket");

const app = express();

app.use(cors());
app.use(express.json());

app.use("/api/auth", authRoutes);
app.use("/api/riders", riderRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/deliveries", deliveryRoutes);

app.get("/", (req, res) => {
    res.json({
        message: "BERAM Delivery Management API is running!",
        status: "success"
    });
});

app.get("/api/health", async (req, res) => {
    try {
        await prisma.$queryRaw`SELECT 1`;

        res.json({
            status: "success",
            message: "API and database are connected",
            database: "connected"
        });
    } catch (error) {
        res.status(500).json({
            status: "error",
            message: "Database connection failed",
            database: "disconnected"
        });
    }
});

const PORT = process.env.PORT || 5000;

const httpServer = http.createServer(app);

initializeSocket(httpServer);

async function startServer() {
    try {
        await prisma.$connect();

        console.log("PostgreSQL connected successfully");

        httpServer.listen(PORT, () => {
            console.log(`Server running on http://localhost:${PORT}`);
            console.log("Socket.IO initialized successfully");
        });

    } catch (error) {
        console.error("Server startup failed:", error);
        process.exit(1);
    }
}

startServer();

async function shutdown() {
    console.log("Shutting down server...");

    httpServer.close();

    await prisma.$disconnect();

    process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
