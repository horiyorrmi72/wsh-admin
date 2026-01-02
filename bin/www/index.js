const app = require("../../server");
const { server_env_variables } = require("../../configs/configVariables");
const logger = require("../../utils/logger");
const port = server_env_variables.port || 4000;

const serverLogger = logger.child({ context: "server-index" });

app.listen(port, () => {
  serverLogger.info(`Server running on port ${port}`);
});
