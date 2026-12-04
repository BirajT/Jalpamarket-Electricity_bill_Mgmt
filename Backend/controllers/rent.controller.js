import RentRecord from "../models/rent.model.js";
import Shop from "../models/shop.model.js";
import { asyncHandler } from "../utils/asynchandler.utils.js";
import CustomError from "../middlewares/error_handler.middleware.js";
import { getPagination } from "../utils/pagination.utils.js";

// POST /api/rent/generate  — create rent records for one or many shops
export const generateRent = asyncHandler(async (req, res) => {
  const { shopId, rentMonth, rentAmount, previousDue, notes } = req.body;

  if (!shopId || !rentMonth || rentAmount === undefined) {
    throw new CustomError("shopId, rentMonth and rentAmount are required", 400);
  }

  const shop = await Shop.findById(shopId);
  if (!shop) throw new CustomError("Shop not found", 404);

  const existing = await RentRecord.findOne({ shopId, rentMonth });
  if (existing) throw new CustomError(`Rent for ${rentMonth} already exists for this shop`, 409);

  const due = previousDue || 0;
  const finalAmount = rentAmount + due;

  const rent = await RentRecord.create({
    shopId,
    rentMonth,
    rentAmount,
    previousDue: due,
    finalAmount,
    remainingDue: finalAmount,
    paymentStatus: "unpaid",
    paidAmount: 0,
    generatedBy: req.user._id,
    notes: notes || null,
  });

  await rent.populate("shopId", "shopName shopNumber ownerName phone");

  res.status(201).json({
    success: true,
    message: "Rent record created successfully",
    data: rent,
  });
});

// GET /api/rent
export const getRents = asyncHandler(async (req, res) => {
  const { page = 1, limit = 100, shopId, rentMonth, paymentStatus } = req.query;
  const skip = (Number(page) - 1) * Number(limit);

  const filter = {};
  if (req.user.role === "shop_owner") {
    filter.shopId = req.user.shopId;
  } else if (shopId) {
    filter.shopId = shopId;
  }

  if (rentMonth) {
    const months = String(rentMonth).split(",").map((m) => m.trim()).filter(Boolean);
    filter.rentMonth = months.length > 1 ? { $in: months } : months[0];
  }
  if (paymentStatus) filter.paymentStatus = paymentStatus;

  const [rents, total] = await Promise.all([
    RentRecord.find(filter)
      .populate("shopId", "shopName shopNumber ownerName phone")
      .populate("generatedBy", "name")
      .sort({ rentMonth: -1, createdAt: -1 })
      .skip(skip)
      .limit(Number(limit)),
    RentRecord.countDocuments(filter),
  ]);

  res.status(200).json({
    success: true,
    message: "Rent records fetched successfully",
    data: rents,
    pagination: getPagination(total, Number(page), Number(limit)),
  });
});

// GET /api/rent/:id
export const getRentById = asyncHandler(async (req, res) => {
  const rent = await RentRecord.findById(req.params.id)
    .populate("shopId", "shopName shopNumber ownerName phone email address")
    .populate("generatedBy", "name email");

  if (!rent) throw new CustomError("Rent record not found", 404);

  if (req.user.role === "shop_owner" && rent.shopId._id.toString() !== req.user.shopId?.toString()) {
    throw new CustomError("Access denied", 403);
  }

  res.status(200).json({ success: true, message: "Rent record fetched", data: rent });
});

// PATCH /api/rent/:id/pay
export const payRent = asyncHandler(async (req, res) => {
  const { amount, paymentMethod, notes } = req.body;

  if (!amount || amount <= 0) throw new CustomError("Valid payment amount is required", 400);

  const rent = await RentRecord.findById(req.params.id);
  if (!rent) throw new CustomError("Rent record not found", 404);
  if (rent.paymentStatus === "paid") throw new CustomError("Rent is already fully paid", 400);

  const remaining = rent.finalAmount - rent.paidAmount;
  if (amount > remaining) throw new CustomError(`Amount exceeds remaining due of ₹${remaining}`, 400);

  const newPaidAmount = rent.paidAmount + amount;
  const newRemainingDue = rent.finalAmount - newPaidAmount;
  const newStatus = newRemainingDue <= 0 ? "paid" : "partial";

  const updated = await RentRecord.findByIdAndUpdate(
    req.params.id,
    {
      paidAmount: newPaidAmount,
      remainingDue: newRemainingDue,
      paymentStatus: newStatus,
      paidAt: newStatus === "paid" ? new Date() : null,
    },
    { new: true }
  ).populate("shopId", "shopName shopNumber ownerName");

  res.status(200).json({ success: true, message: "Rent payment recorded", data: updated });
});

// PUT /api/rent/:id
export const updateRent = asyncHandler(async (req, res) => {
  const { rentAmount, previousDue, rentMonth, notes } = req.body;

  const rent = await RentRecord.findById(req.params.id);
  if (!rent) throw new CustomError("Rent record not found", 404);
  if (rent.paymentStatus === "paid") throw new CustomError("Cannot edit a fully paid rent record", 400);

  const newRentAmount  = rentAmount   ?? rent.rentAmount;
  const newPreviousDue = previousDue  ?? rent.previousDue;
  const newRentMonth   = rentMonth    ?? rent.rentMonth;

  if (newRentMonth !== rent.rentMonth) {
    const dup = await RentRecord.findOne({ shopId: rent.shopId, rentMonth: newRentMonth, _id: { $ne: rent._id } });
    if (dup) throw new CustomError(`Rent for ${newRentMonth} already exists for this shop`, 409);
  }

  const finalAmount   = newRentAmount + newPreviousDue;
  const remainingDue  = Math.max(0, finalAmount - rent.paidAmount);
  const paymentStatus = rent.paidAmount <= 0 ? "unpaid" : remainingDue <= 0 ? "paid" : "partial";

  const updated = await RentRecord.findByIdAndUpdate(
    req.params.id,
    { rentMonth: newRentMonth, rentAmount: newRentAmount, previousDue: newPreviousDue, finalAmount, remainingDue, paymentStatus, notes: notes ?? rent.notes },
    { new: true, runValidators: true }
  ).populate("shopId", "shopName shopNumber ownerName phone");

  res.status(200).json({ success: true, message: "Rent record updated", data: updated });
});

// DELETE /api/rent/:id
export const deleteRent = asyncHandler(async (req, res) => {
  const rent = await RentRecord.findById(req.params.id);
  if (!rent) throw new CustomError("Rent record not found", 404);
  if (rent.paymentStatus === "paid") throw new CustomError("Cannot delete a paid rent record", 400);

  await RentRecord.findByIdAndDelete(req.params.id);
  res.status(200).json({ success: true, message: "Rent record deleted", data: null });
});

// GET /api/rent/shop/:shopId/last  — get last rent for auto-fill previousDue
export const getLastRent = asyncHandler(async (req, res) => {
  const last = await RentRecord.findOne({ shopId: req.params.shopId })
    .sort({ rentMonth: -1 })
    .select("rentAmount rentMonth paymentStatus finalAmount paidAmount remainingDue");

  res.status(200).json({
    success: true,
    message: "Last rent fetched",
    data: last
      ? {
          rentAmount: last.rentAmount,
          lastRentMonth: last.rentMonth,
          previousDue: last.paymentStatus === "paid" ? 0 : Math.max(last.remainingDue, last.finalAmount - last.paidAmount),
        }
      : { rentAmount: 0, lastRentMonth: null, previousDue: 0 },
  });
});
