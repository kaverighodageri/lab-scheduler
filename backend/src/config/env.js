const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

module.exports = {
  port: Number(process.env.PORT || 5000),
  jwtSecret: process.env.JWT_SECRET || 'dev_insecure_jwt_secret_change_in_env',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '8h',
  cookieName: 'auth_token'
};
