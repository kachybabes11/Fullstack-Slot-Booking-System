import mongoose from "mongoose";

const { Schema } = mongoose;

const packageSchema = new Schema(
  {
    slug: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    category: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    description: { type: String, required: true },
    fullDescription: { type: String, default: "" },
    mediaType: { type: String, default: null },
    mediaSrc: { type: String, default: null },
    thumbnail: { type: String, default: null },
    features: { type: [Schema.Types.Mixed], default: [] },
    extraFeatures: { type: [Schema.Types.Mixed], default: [] },
    duration: { type: String, default: null },
    delivery: { type: String, default: null },
    price: { type: Number, required: true, min: 0 },
    popular: { type: Boolean, default: false },
    packageType: { type: String, default: "standard", trim: true },
    isHourly: { type: Boolean, default: false },
    bookingConfig: { type: Schema.Types.Mixed, default: {} },
    isActive: { type: Boolean, default: true },
    durationMinutes: { type: Number, default: null, min: 1 },
    hourlyRate: { type: Number, default: null, min: 0 },
  },
  {
    timestamps: true,
    versionKey: false,
    collection: "packages",
  },
);

const Package =
  mongoose.models.Package || mongoose.model("Package", packageSchema);

export async function findAllPackages({
  activeOnly = true,
  packageType = null,
} = {}) {
  const filter = {};

  if (activeOnly) {
    filter.isActive = true;
  }

  if (packageType) {
    filter.packageType = packageType;
  }

  return Package.find(filter).sort({ _id: 1 }).lean().exec();
}

export async function findPackageById(id) {
  if (!/^[\da-f]{24}$/i.test(String(id || ""))) {
    return null;
  }

  return Package.findById(id).lean().exec();
}

export async function findPackageBySlug(slug) {
  return Package.findOne({ slug }).lean().exec();
}

export async function createPackage(data) {
  const pkg = await Package.create(data);
  return pkg.toObject();
}

export async function updatePackage(id, data) {
  if (!/^[\da-f]{24}$/i.test(String(id || ""))) {
    return null;
  }

  return Package.findByIdAndUpdate(
    id,
    { $set: data },
    { new: true, runValidators: true },
  )
    .lean()
    .exec();
}

export async function deletePackage(id) {
  if (!/^[\da-f]{24}$/i.test(String(id || ""))) {
    return null;
  }

  return Package.findByIdAndDelete(id).lean().exec();
}

export async function upsertPackages(packages) {
  const operations = packages.map(({ id, ...data }) => ({
    updateOne: {
      filter: { slug: data.slug },
      update: { $set: data },
      upsert: true,
    },
  }));

  if (operations.length > 0) {
    await Package.bulkWrite(operations, { ordered: true });
  }
}
