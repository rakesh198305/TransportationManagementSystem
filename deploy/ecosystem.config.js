module.exports = {
  apps: [
    {
      name: 'tms-api-server',
      cwd: '/var/www/tms-platform/apps/api-server',
      script: 'npx',
      args: 'tsx src/index.ts',
      instances: 1, // Keep 1 instance unless Socket.io Redis adapter is configured
      autorestart: true,
      watch: false,
      max_memory_restart: '512M',
      env: {
        NODE_ENV: 'production',
        PORT: 4000,
      },
    },
    {
      name: 'tms-web-portal',
      cwd: '/var/www/tms-platform/apps/web-portal',
      script: 'npm',
      args: 'run start -- -p 3000',
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: '512M',
      env: {
        NODE_ENV: 'production',
        PORT: 3000,
      },
    },
  ],
};
