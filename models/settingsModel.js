const mongoose = require('mongoose');
const { Schema } = mongoose;

const socialsSchema = new Schema(
	{
		facebook: { type: String, trim: true, default: '' },
		instagram: { type: String, trim: true, default: '' },
		x: { type: String, trim: true, default: '' },
		linkedin: { type: String, trim: true, default: '' },
		youtube: { type: String, trim: true, default: '' },
		tiktok: { type: String, trim: true, default: '' },
	},
	{ _id: false }
);

const settingsSchema = new Schema(
	{
		key: { type: String, default: 'site', unique: true, immutable: true },
		helplinePhone: { type: String, trim: true },
		whatsappNumber: { type: String, trim: true },
		email: { type: String, trim: true, lowercase: true },
		address: { type: String, trim: true },
		donateUrl: { type: String, trim: true },
		emergencyNumber: { type: String, trim: true },
		about: { type: String, trim: true },
		socials: { type: socialsSchema, default: () => ({}) },
		updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
	},
	{ timestamps: true }
);

const Settings = mongoose.model('Settings', settingsSchema);
module.exports = Settings;
