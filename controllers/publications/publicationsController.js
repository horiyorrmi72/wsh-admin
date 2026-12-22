const { default: mongoose } = require("mongoose");
const Publication = require("../../models/publicationsModel");
const { cloudinary } = require("../../utils/uploads/cloudinary");
const logger = require("../../utils/logger");

const pubControllerLogger = logger.child({ context: "publicationController" });

/**
 * Adds a new publication to the database.
 *
 * @async
 * @function addPublication
 * @param {Object} req - The request object.
 * @param {Object} req.body - The body of the request containing publication details.
 * @param {string} req.body.title - The title of the publication.
 * @param {string} req.body.description - The description of the publication.
 * @param {string} [req.body.authors='Women Safe House'] - The authors of the publication (default is 'Women Safe House').
 * @param {string} req.body.publicationDate - The publication date in ISO format.
 * @param {string} req.body.publicationUrl - The URL of the publication.
 * @param {string} req.body.category - The category of the publication.
 * @param {Object} res - The response object.
 * @returns {Promise<void>} Sends a JSON response with the result of the operation.
 *
 * @throws {Error} Returns a 400 status if required parameters are missing or invalid.
 * @throws {Error} Returns a 409 status if a publication with the same title already exists.
 * @throws {Error} Returns a 500 status for internal server errors.
 */
const addPublication = async (req, res) => {
  let {
    title,
    description,
    authors = "Women Safe House",
    publicationDate,
    category,
  } = req.body;
  pubControllerLogger.info(`Publication body: ${JSON.stringify(req.body)}`);
  if (!title || !description || !publicationDate || !category) {
    return res.status(400).json({
      message:
        "Missing required fields: title, description, publicationDate, category",
    });
  }
  if (!req.file) {
    return res.status(400).json({
      message: "Publication file is required",
    });
  }

  try {
    const existingPublication = await Publication.findOne({ title });
    if (existingPublication) {
      return res.status(409).json({
        message: "Publication with a similar title already exists",
      });
    }
    pubControllerLogger.info(
      `Received file: ${JSON.stringify({
        originalname: req.file.originalname,
        mimetype: req.file.mimetype,
        size: req.file.size,
        path: req.file.path,
      })}`,
    );

    const uploadedFile = await cloudinary.uploader.upload(req.file.path, {
      folder: "wsh-publications",
      resource_type: "auto",
      access_mode: "public",
    });
    pubControllerLogger.info(
      `Cloudinary upload successful: ${uploadedFile.secure_url}`,
    );

    const fileUrl =
      uploadedFile.resource_type === "raw"
        ? uploadedFile.url.replace("/upload/", "/raw/upload/")
        : uploadedFile.secure_url;

    const filePublicId = uploadedFile.public_id;
    const validCategories = [
      "Policy",
      "Report",
      "Research",
      "Article",
      "News",
      "Brief",
      "Others",
    ];

    const normalizedCategory = validCategories.find(
      (cat) => cat.toLowerCase() === category.toLowerCase(),
    );

    if (!normalizedCategory) {
      return res.status(400).json({
        message: `Invalid category. Must be one of: ${validCategories.join(", ")}`,
      });
    }

    const publication = new Publication({
      title,
      description,
      authors,
      publicationDate: new Date(publicationDate),
      publicationUrl: fileUrl,
      filePublicId: filePublicId,
      category: normalizedCategory,
    });

    await publication.save();

    pubControllerLogger.info(
      `Publication added successfully: ${publication._id}`,
    );

    return res.status(201).json({
      message: "Publication added successfully",
      publication,
    });
  } catch (error) {
    pubControllerLogger.error(`Error in addPublication: ${error.message}`);
    return res.status(500).json({
      message: "Internal Server Error",
      error: error.message,
    });
  }
};

/**
 * Deletes a publication by its ID.
 *
 * @async
 * @function deletePublication
 * @param {Object} req - The request object.
 * @param {Object} req.params - The parameters from the request.
 * @param {string} req.params.id - The ID of the publication to delete.
 * @param {Object} res - The response object.
 * @returns {Promise<void>} Sends a JSON response indicating the result of the deletion.
 *
 * @throws {Error} Returns a 400 status if the ID is not provided.
 * @throws {Error} Returns a 404 status if the publication is not found.
 * @throws {Error} Returns a 500 status if there is an error during deletion.
 */
const deletePublication = async (req, res) => {
  const { id } = req.params;

  if (!id) {
    return res.status(400).json({
      message: "Please provide a publication ID to delete",
    });
  }

  try {
    const deletedPub = await Publication.findByIdAndDelete(id);

    if (!deletedPub) {
      return res.status(404).json({ message: "Publication not found" });
    }

    if (deletedPub.filePublicId) {
      try {
        await cloudinary.uploader.destroy(deletedPub.filePublicId, {
          resource_type: "raw",
        });
        pubControllerLogger.info(
          `Deleted file from Cloudinary: ${JSON.stringify({
            filePublicId: deletedPub.filePublicId,
          })}`,
          "Deleted file from Cloudinary",
        );
      } catch (error) {
        pubControllerLogger.error(
          `Error deleting from Cloudinary: ${JSON.stringify({
            error: error.message,
          })}`,
          "Error deleting file from Cloudinary",
        );
      }
    }

    return res.status(200).json({
      message: "Publication deleted successfully",
    });
  } catch (error) {
    pubControllerLogger.error(
      `Error deleting publication: ${JSON.stringify({
        error: error.message,
        stack: error.stack,
      })}`,
      "Error deleting publication file",
    );
    return res.status(500).json({
      message: "Error deleting publication",
      error: error.message,
    });
  }
};

/**
 * Retrieves a list of publications from the database.
 *
 * @async
 * @function getPublications
 * @param {Object} req - The request object.
 * @param {Object} res - The response object.
 * @returns {Promise<void>} Sends a JSON response containing the list of publications or an error message.
 * @throws {Error} Returns a 500 status code with an error message if an exception occurs.
 */
const PUBLICATION_CATEGORIES = [
  "Policy",
  "Report",
  "Research",
  "Article",
  "News",
  "Brief",
  "Others",
];

/**
 * Supports optional query parameters:
 * - `page` and `limit`: paginate the results (newest first). Without them,
 *   every publication is returned, as before, so older clients keep working.
 * - `category`: only return publications in that category.
 * The response always includes `categories`: the categories that have at least
 * one publication, for building filters.
 */
const getPublications = async (req, res) => {
  try {
    const filter = {};
    const category = PUBLICATION_CATEGORIES.find(
      (c) => c.toLowerCase() === String(req.query.category || "").toLowerCase(),
    );
    if (category) filter.category = category;

    const categories = await Publication.distinct("category");
    const query = Publication.find(filter).sort({ publicationDate: -1, _id: -1 });

    if (req.query.page === undefined && req.query.limit === undefined) {
      const publications = await query;
      return res.status(200).json({ publications, categories });
    }

    const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 10, 1), 100);
    const [publications, total] = await Promise.all([
      query.skip((page - 1) * limit).limit(limit),
      Publication.countDocuments(filter),
    ]);
    return res.status(200).json({
      publications,
      categories,
      pagination: {
        currentPage: page,
        totalPages: Math.max(Math.ceil(total / limit), 1),
        total,
      },
    });
  } catch (error) {
    pubControllerLogger.error(
      `Error in getPublications: ${JSON.stringify({
        error: error.message,
        stack: error.stack,
      })}`,
    );
    return res
      .status(500)
      .json({ message: "Internal Server Error", error: error.message });
  }
};

/**
 * Retrieves a publication by its ID.
 *
 * @async
 * @function publicationById
 * @param {Object} req - The request object.
 * @param {Object} req.params - The parameters from the request.
 * @param {string} req.params.id - The ID of the publication to retrieve.
 * @param {Object} res - The response object.
 * @returns {Promise<void>} Sends a JSON response with the publication data if found,
 * or an error message if the publication is not found or an error occurs.
 *
 * @throws {Error} Returns a 400 status if the ID is not provided.
 * Returns a 404 status if the publication is not found.
 * Returns a 500 status if an internal server error occurs.
 */
const publicationById = async (req, res) => {
  try {
    const { id } = req.params;
    if (!id) {
      return res.status(400).json({
        message:
          "Selected data is either deleted or does not exist!, please select a valid data.",
      });
    }

    const publication = await Publication.findById(id);
    if (!publication) {
      return res.status(404).json({ message: "Publication not found" });
    }

    return res.status(200).json({ publication });
  } catch (error) {
    pubControllerLogger.error(
      `Error in publicationById: ${JSON.stringify({
        error: error.message,
        stack: error.stack,
      })}`,
    );
    return res
      .status(500)
      .json({ message: "Internal Server Error", error: error.message });
  }
};

module.exports = {
  addPublication,
  deletePublication,
  getPublications,
  publicationById,
};
