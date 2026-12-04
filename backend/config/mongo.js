import mongoose from "mongoose";

export async function connectMongo() {
  const uri = String(process.env.MONGODB_URI || "").trim();

  if (!uri) {
    throw new Error("MONGODB_URI is required.");
  }

  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 10_000,
  });
}

export async function disconnectMongo() {
  await mongoose.disconnect();
}
