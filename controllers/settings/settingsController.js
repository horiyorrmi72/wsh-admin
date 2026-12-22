const Settings = require('../../models/settingsModel');
const logger = require('../../utils/logger');

const settingsLogger = logger.child({ context: 'settingsController' });

const SITE_KEY = 'site';
const SOCIAL_KEYS = ['facebook', 'instagram', 'x', 'linkedin', 'youtube', 'tiktok'];

const PHONE_RE = /^\+?[0-9][0-9 ()-]{5,22}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const URL_RE = /^https?:\/\/[^\s]+$/i;

/**
 * Field rules for the editable settings. Each rule returns an error message,
 * or null when the value is acceptable. Empty strings are allowed only where noted.
 */
const RULES = {
	helplinePhone: (v) => (PHONE_RE.test(v) ? null : 'Helpline phone must be a valid phone number, e.g. +2348121133399.'),
	whatsappNumber: (v) => (PHONE_RE.test(v) ? null : 'WhatsApp number must be a valid phone number, e.g. +2348121133399.'),
	email: (v) => (EMAIL_RE.test(v) && v.length <= 200 ? null : 'Email must be a valid email address.'),
	address: (v) => (v.length >= 3 && v.length <= 200 ? null : 'Address must be between 3 and 200 characters.'),
	donateUrl: (v) => (URL_RE.test(v) && v.length <= 500 ? null : 'Donate link must be a full web address starting with https://.'),
	emergencyNumber: (v) => (/^[0-9]{2,6}$/.test(v) ? null : 'Emergency number must be 2–6 digits, e.g. 112.'),
	about: (v) => (v.length >= 20 && v.length <= 1200 ? null : 'About text must be between 20 and 1200 characters.'),
};

const toPublic = (doc) => {
	if (!doc) return {};
	const { helplinePhone, whatsappNumber, email, address, donateUrl, emergencyNumber, about, socials, updatedAt } = doc;
	return { helplinePhone, whatsappNumber, email, address, donateUrl, emergencyNumber, about, socials, updatedAt };
};

/**
 * Returns the organisation settings used by the public website.
 * Responds with `{ settings: {} }` when nothing has been saved yet, so the
 * website keeps using its built-in defaults.
 */
const getSettings = async (req, res) => {
	try {
		const doc = await Settings.findOne({ key: SITE_KEY }).lean();
		return res.status(200).json({ settings: toPublic(doc) });
	} catch (error) {
		settingsLogger.error(`Error fetching settings: ${error.message}`);
		return res.status(500).json({ message: 'Error fetching settings', error: error.message });
	}
};

/**
 * Updates the organisation settings (admins only). Only the fields sent are
 * changed; unknown fields are ignored.
 */
const updateSettings = async (req, res) => {
	const body = req.body || {};
	const update = {};
	const errors = [];

	for (const [field, check] of Object.entries(RULES)) {
		if (body[field] === undefined) continue;
		const value = String(body[field]).trim();
		const problem = check(value);
		if (problem) errors.push(problem);
		else update[field] = value;
	}

	if (body.socials !== undefined) {
		if (typeof body.socials !== 'object' || body.socials === null) {
			errors.push('Social links must be an object.');
		} else {
			for (const key of SOCIAL_KEYS) {
				if (body.socials[key] === undefined) continue;
				const value = String(body.socials[key]).trim();
				// An empty value hides that social network on the website.
				if (value && !(URL_RE.test(value) && value.length <= 300)) {
					errors.push(`The ${key} link must be a full web address starting with https://.`);
				} else {
					update[`socials.${key}`] = value;
				}
			}
		}
	}

	if (errors.length) return res.status(400).json({ message: errors.join(' '), errors });
	if (!Object.keys(update).length) return res.status(400).json({ message: 'No settings were provided.' });

	try {
		const doc = await Settings.findOneAndUpdate(
			{ key: SITE_KEY },
			{ $set: { ...update, updatedBy: req.user?.id } },
			{ new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
		).lean();
		settingsLogger.info(`Settings updated: ${Object.keys(update).join(', ')}`);
		return res.status(200).json({ message: 'Settings updated successfully', settings: toPublic(doc) });
	} catch (error) {
		settingsLogger.error(`Error updating settings: ${error.message}`);
		return res.status(500).json({ message: 'Error updating settings', error: error.message });
	}
};

module.exports = { getSettings, updateSettings, RULES, SOCIAL_KEYS };
