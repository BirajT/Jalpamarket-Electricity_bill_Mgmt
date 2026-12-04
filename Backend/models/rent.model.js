import mongoose from "mongoose";

const rentSchema = new mongoose.Schema(
  {
    shopId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Shop",
      required: [true, "Shop ID is required"],
    },
    rentMonth: {
      type: String, // BS month key "YYYY-MM" e.g. "2082-06"
      required: [true, "Rent month is required"],
    },
    rentAmount: {
      type: Number,
      required: [true, "Rent amount is required"],
      min: 0,
    },
    previousDue: {
      type: Number,
      default: 0,
      min: 0,
    },
    finalAmount: {
      type: Number,
      required: true,
      min: 0,
    },
    paymentStatus: {
      type: String,
      enum: ["unpaid", "partial", "paid"],
      default: "unpaid",
    },
    paidAmount: {
      type: Number,
      default: 0,
      min: 0,
    },
    remainingDue: {
      type: Number,
      default: 0,
      min: 0,
    },
    generatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
    paidAt: {
      type: Date,
      default: null,
    },
    notes: {
      type: String,
      trim: true,
      default: null,
    },
  },
  { timestamps: true }
);

// Prevent duplicate rent for same shop + month
rentSchema.index({ shopId: 1, rentMonth: 1 }, { unique: true });

const RentRecord = mongoose.model("RentRecord", rentSchema);
export default RentRecord;
