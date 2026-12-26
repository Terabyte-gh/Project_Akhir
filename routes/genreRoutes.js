const express = require("express");
const genreController = require("../controller/genreController");
const authMiddleware = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/roleMiddleware");

const router = express.Router();

router.get("/", genreController.getAll);
router.get("/:id", genreController.getById);
router.post("/", authMiddleware, authorizeRoles("admin"), genreController.create);
router.put("/:id", authMiddleware, authorizeRoles("admin"), genreController.update);
router.delete("/:id", authMiddleware, authorizeRoles("admin"), genreController.remove);

module.exports = router;
