const express = require("express");
const ulasanController = require("../controller/ulasanController");
const authMiddleware = require("../middleware/authMiddleware");

const router = express.Router();

router.get("/", ulasanController.getAll);
router.get("/:id", ulasanController.getById);
router.post("/", authMiddleware, ulasanController.create);
router.put("/:id", authMiddleware, ulasanController.update);
router.delete("/:id", authMiddleware, ulasanController.remove);

module.exports = router;
