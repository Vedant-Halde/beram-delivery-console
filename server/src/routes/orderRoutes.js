
const express = require("express");
const router = express.Router();

const {
    createOrder,
    getAllOrders,
    getOrderById,
    updateOrderStatus,
    getOrderHistory
} = require("../controllers/orderController");

const {
    authenticateToken,
    authorizeRoles
} = require("../middleware/authMiddleware");

// All order routes require Admin authentication
router.use(authenticateToken, authorizeRoles("ADMIN"));

// Create Order
router.post("/", createOrder);

// Get All Orders
router.get("/", getAllOrders);

// Get Order Status History
router.get("/:id/history", getOrderHistory);

// Get Order Details
router.get("/:id", getOrderById);

// Update Order Status
router.patch("/:id/status", updateOrderStatus);

module.exports = router;
