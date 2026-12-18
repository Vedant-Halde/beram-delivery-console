
const express = require("express");
const router = express.Router();

const { login } = require("../controllers/authController");

const {
    authenticateToken,
    authorizeRoles
} = require("../middleware/authMiddleware");

// Login
router.post("/login", login);

// Get logged-in user details
router.get("/me", authenticateToken, (req, res) => {
    res.json({
        status: "success",
        user: req.user
    });
});

// Admin-only test route
router.get(
    "/admin-test",
    authenticateToken,
    authorizeRoles("ADMIN"),
    (req, res) => {
        res.json({
            status: "success",
            message: "Admin access granted",
            user: req.user
        });
    }
);

// Rider-only test route
router.get(
    "/rider-test",
    authenticateToken,
    authorizeRoles("RIDER"),
    (req, res) => {
        res.json({
            status: "success",
            message: "Rider access granted",
            user: req.user
        });
    }
);

module.exports = router;