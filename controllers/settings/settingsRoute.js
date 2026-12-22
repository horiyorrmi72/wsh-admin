const express = require('express');
const router = express.Router();
const settings = require('./settingsController');
const { auth, isAdmin } = require('../auth/authUtils');

router.get('/', settings.getSettings);
router.put('/', auth, isAdmin, settings.updateSettings);

module.exports = router;
