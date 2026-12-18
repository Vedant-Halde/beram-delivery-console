
const express = require("express");
const router = express.Router();

const {
    createRider,
    getAllRiders,
    getRiderById,
    updateRiderAvailability,
    updateMyAvailability,
    updateMyLocation,
    updateRiderStatus
} = require("../controllers/riderController");

const {
    authenticateToken,
    authorizeRoles
} = require("../middleware/authMiddleware");

// Rider-only self-service routes.
router.patch(
    "/me/availability",
    authenticateToken,
    authorizeRoles("RIDER"),
    updateMyAvailability
);

router.patch(
    "/me/location",
    authenticateToken,
    authorizeRoles("RIDER"),
    updateMyLocation
);

// Admin-only rider management.
router.use(authenticateToken, authorizeRoles("ADMIN"));

router.post("/", createRider);
router.get("/", getAllRiders);
router.get("/:id", getRiderById);
router.patch("/:id/availability", updateRiderAvailability);
router.patch("/:id/status", updateRiderStatus);

module.exports = router;
