const express = require("express");
const penulisController = require("../controller/penulisController");
const authMiddleware = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/roleMiddleware");

const router = express.Router();

router.get("/", penulisController.getAll);
router.get("/:id", penulisController.getById);
router.post("/", authMiddleware, authorizeRoles("admin"), penulisController.create);
router.put("/:id", authMiddleware, authorizeRoles("admin"), penulisController.update);
router.delete("/:id", authMiddleware, authorizeRoles("admin"), penulisController.remove);

module.exports = router;
