// Palestine Smart Waste - Waste Management module (module_id: waste), Smart City Integration Pack v3.0
// Start: node server.js   then open http://localhost:4007
const config = require('./src/config');
const { createApp } = require('./src/app');
const { createServer } = require('./src/http/server');

async function main() {
  const ctx = createApp();
  await ctx.start();
  const server = createServer(ctx);
  server.listen(config.PORT, () => {
    console.log('');
    console.log('  Palestine Smart Waste  |  module: waste  |  contract v3.0');
    console.log(`  Dashboard:  http://localhost:${config.PORT}`);
    console.log(`  Health:     http://localhost:${config.PORT}/health`);
    console.log(`  Hub mode:   ${ctx.adapter.mode}${ctx.adapter.mode === 'live' ? ` (${config.HUB_URL})` : ' (in-process mock Hub + simulated partners)'}`);
    console.log('');
  });
  const shutdown = () => { server.close(); ctx.stop(); process.exit(0); };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
