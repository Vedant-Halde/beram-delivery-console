
const express = require("express");
const router = express.Router();

const {
    createDeliveryAssignment,
    getAllDeliveries,
    getDeliveryById,
    acceptDelivery,
    updateDeliveryStatus
} = require("../controllers/deliveryController");

const {
    authenticateToken,
    authorizeRoles
} = require("../middleware/authMiddleware");

router.use(authenticateToken);

// Admin and Rider
router.get("/", authorizeRoles("ADMIN", "RIDER"), getAllDeliveries);
router.get("/:id", authorizeRoles("ADMIN", "RIDER"), getDeliveryById);

// Admin only
router.post(
    "/assign",
    authorizeRoles("ADMIN"),
    createDeliveryAssignment
);

// Rider only
router.patch(
    "/:id/accept",
    authorizeRoles("RIDER"),
    acceptDelivery
);

// Admin and Rider
router.patch(
    "/:id/status",
    authorizeRoles("ADMIN", "RIDER"),
    updateDeliveryStatus
);

module.exports = router;
