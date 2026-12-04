import { Router } from "express";
import {
  generateRent,
  getRents,
  getRentById,
  payRent,
  updateRent,
  deleteRent,
  getLastRent,
} from "../controllers/rent.controller.js";
import { authenticate } from "../middlewares/authenticate.middleware.js";

const router = Router();

router.post("/generate", authenticate(["super_admin"]), generateRent);
router.get("/", authenticate(["super_admin", "shop_owner"]), getRents);
router.get("/shop/:shopId/last", authenticate(["super_admin"]), getLastRent);
router.get("/:id", authenticate(["super_admin", "shop_owner"]), getRentById);
router.put("/:id", authenticate(["super_admin"]), updateRent);
router.patch("/:id/pay", authenticate(["super_admin"]), payRent);
router.delete("/:id", authenticate(["super_admin"]), deleteRent);

export default router;
