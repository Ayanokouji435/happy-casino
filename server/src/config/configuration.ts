import { jwtSecret } from './jwt-secret';
export default () => ({
  port: parseInt(process.env.PORT, 10) || 3000,
  jwtSecret: jwtSecret(),
});
