import { createServer } from 'node:http';
import { getJobStats, listJobs } from '../models/job.js';
import { listDLQ } from '../dlq/dlq.js';
import { getWorkerCount, getActiveWorkers } from '../queue/manager.js';
import { listConfig } from '../config/config.js';
import chalk from 'chalk';

/**
 * Start the minimal web dashboard.
 * @param {number} port
 */
export function startDashboard(port = 3737) {
  const server = createServer((req, res) => {
    const url = new URL(req.url, `http://localhost:${port}`);

    // CORS headers
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET');

    try {
      if (url.pathname === '/api/status') {
        const stats = getJobStats();
        const workers = getActiveWorkers();
        const config = listConfig();
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ stats, workers, config }));
      } else if (url.pathname === '/api/jobs') {
        const state = url.searchParams.get('state');
        const jobs = listJobs(state || undefined);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(jobs));
      } else if (url.pathname === '/api/dlq') {
        const entries = listDLQ();
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(entries));
      } else {
        // Serve the dashboard HTML
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(getDashboardHTML());
      }
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: err.message }));
    }
  });

  server.listen(port, () => {
    console.log(chalk.green(`✔ Dashboard running at ${chalk.underline(`http://localhost:${port}`)}`));
    console.log(chalk.dim('Press Ctrl+C to stop.'));
  });
}

function getDashboardHTML() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>QueueCTL Dashboard</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

    :root {
      --bg: #0f0f13;
      --surface: #1a1a24;
      --surface2: #22223a;
      --border: #2d2d4a;
      --text: #e2e2f0;
      --text-dim: #8888a0;
      --accent: #6c5ce7;
      --accent2: #a29bfe;
      --green: #00cec9;
      --yellow: #fdcb6e;
      --red: #ff6b6b;
      --blue: #74b9ff;
      --magenta: #e056a0;
      --radius: 12px;
      --shadow: 0 4px 24px rgba(0,0,0,0.4);
    }

    body {
      font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
      background: var(--bg);
      color: var(--text);
      min-height: 100vh;
      padding: 0;
    }

    .topbar {
      background: linear-gradient(135deg, var(--accent), #4834d4);
      padding: 20px 32px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      box-shadow: 0 2px 20px rgba(108,92,231,0.3);
    }

    .topbar h1 {
      font-size: 22px;
      font-weight: 700;
      letter-spacing: -0.5px;
    }

    .topbar .refresh-info {
      font-size: 13px;
      opacity: 0.8;
    }

    .container {
      max-width: 1200px;
      margin: 0 auto;
      padding: 24px;
    }

    .stats-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
      gap: 16px;
      margin-bottom: 28px;
    }

    .stat-card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 20px;
      text-align: center;
      transition: transform 0.2s, box-shadow 0.2s;
    }

    .stat-card:hover {
      transform: translateY(-2px);
      box-shadow: var(--shadow);
    }

    .stat-card .label {
      font-size: 12px;
      text-transform: uppercase;
      letter-spacing: 1px;
      color: var(--text-dim);
      margin-bottom: 8px;
    }

    .stat-card .value {
      font-size: 36px;
      font-weight: 700;
    }

    .stat-card.pending .value { color: var(--yellow); }
    .stat-card.processing .value { color: var(--blue); }
    .stat-card.completed .value { color: var(--green); }
    .stat-card.failed .value { color: var(--red); }
    .stat-card.dead .value { color: var(--magenta); }
    .stat-card.workers .value { color: var(--accent2); }

    .section {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      margin-bottom: 24px;
      overflow: hidden;
    }

    .section-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 16px 20px;
      background: var(--surface2);
      border-bottom: 1px solid var(--border);
    }

    .section-header h2 {
      font-size: 16px;
      font-weight: 600;
    }

    .filter-btns {
      display: flex;
      gap: 6px;
    }

    .filter-btn {
      background: var(--surface);
      border: 1px solid var(--border);
      color: var(--text-dim);
      padding: 4px 12px;
      border-radius: 20px;
      font-size: 12px;
      cursor: pointer;
      transition: all 0.15s;
    }

    .filter-btn:hover, .filter-btn.active {
      background: var(--accent);
      color: white;
      border-color: var(--accent);
    }

    table {
      width: 100%;
      border-collapse: collapse;
    }

    th {
      text-align: left;
      padding: 12px 16px;
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 1px;
      color: var(--text-dim);
      border-bottom: 1px solid var(--border);
    }

    td {
      padding: 10px 16px;
      font-size: 13px;
      border-bottom: 1px solid rgba(45,45,74,0.5);
      max-width: 250px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    tr:hover td {
      background: rgba(108,92,231,0.05);
    }

    .state-badge {
      display: inline-block;
      padding: 2px 10px;
      border-radius: 12px;
      font-size: 11px;
      font-weight: 600;
      text-transform: uppercase;
    }

    .state-pending { background: rgba(253,203,110,0.15); color: var(--yellow); }
    .state-processing { background: rgba(116,185,255,0.15); color: var(--blue); }
    .state-completed { background: rgba(0,206,201,0.15); color: var(--green); }
    .state-failed { background: rgba(255,107,107,0.15); color: var(--red); }
    .state-dead { background: rgba(224,86,160,0.15); color: var(--magenta); }

    .empty-state {
      text-align: center;
      padding: 40px;
      color: var(--text-dim);
    }

    @keyframes pulse {
      0%, 100% { opacity: 1; }
      50% { opacity: 0.5; }
    }

    .live-dot {
      display: inline-block;
      width: 8px;
      height: 8px;
      background: var(--green);
      border-radius: 50%;
      margin-right: 8px;
      animation: pulse 2s ease-in-out infinite;
    }
  </style>
</head>
<body>
  <div class="topbar">
    <h1>⚡ QueueCTL Dashboard</h1>
    <span class="refresh-info"><span class="live-dot"></span>Auto-refreshes every 3s</span>
  </div>

  <div class="container">
    <div class="stats-grid" id="stats"></div>

    <div class="section">
      <div class="section-header">
        <h2>Jobs</h2>
        <div class="filter-btns" id="filters">
          <button class="filter-btn active" data-state="">All</button>
          <button class="filter-btn" data-state="pending">Pending</button>
          <button class="filter-btn" data-state="processing">Processing</button>
          <button class="filter-btn" data-state="completed">Completed</button>
          <button class="filter-btn" data-state="failed">Failed</button>
          <button class="filter-btn" data-state="dead">Dead</button>
        </div>
      </div>
      <div id="jobs-table"></div>
    </div>

    <div class="section">
      <div class="section-header">
        <h2>Dead Letter Queue</h2>
      </div>
      <div id="dlq-table"></div>
    </div>
  </div>

  <script>
    let currentFilter = '';

    // Stat card rendering
    function renderStats(data) {
      const stats = data.stats;
      const workers = data.workers || [];
      document.getElementById('stats').innerHTML = [
        card('Pending', stats.pending, 'pending'),
        card('Processing', stats.processing, 'processing'),
        card('Completed', stats.completed, 'completed'),
        card('Failed', stats.failed, 'failed'),
        card('Dead (DLQ)', stats.dead, 'dead'),
        card('Workers', workers.length, 'workers'),
      ].join('');
    }

    function card(label, value, cls) {
      return '<div class="stat-card ' + cls + '"><div class="label">' + label + '</div><div class="value">' + value + '</div></div>';
    }

    // Jobs table rendering
    function renderJobs(jobs) {
      if (!jobs.length) {
        document.getElementById('jobs-table').innerHTML = '<div class="empty-state">No jobs found</div>';
        return;
      }
      let html = '<table><thead><tr><th>ID</th><th>Command</th><th>State</th><th>Attempts</th><th>Priority</th><th>Created</th></tr></thead><tbody>';
      for (const j of jobs) {
        html += '<tr>';
        html += '<td title="' + esc(j.id) + '">' + esc(j.id.length > 16 ? j.id.slice(0,8) + '…' : j.id) + '</td>';
        html += '<td title="' + esc(j.command) + '">' + esc(j.command) + '</td>';
        html += '<td><span class="state-badge state-' + j.state + '">' + j.state + '</span></td>';
        html += '<td>' + j.attempts + '/' + j.max_retries + '</td>';
        html += '<td>' + j.priority + '</td>';
        html += '<td>' + fmtDate(j.created_at) + '</td>';
        html += '</tr>';
      }
      html += '</tbody></table>';
      document.getElementById('jobs-table').innerHTML = html;
    }

    // DLQ table rendering
    function renderDLQ(entries) {
      if (!entries.length) {
        document.getElementById('dlq-table').innerHTML = '<div class="empty-state">DLQ is empty</div>';
        return;
      }
      let html = '<table><thead><tr><th>Job ID</th><th>Command</th><th>Attempts</th><th>Error</th><th>Failed At</th></tr></thead><tbody>';
      for (const e of entries) {
        html += '<tr>';
        html += '<td>' + esc(e.original_job_id.length > 16 ? e.original_job_id.slice(0,8) + '…' : e.original_job_id) + '</td>';
        html += '<td>' + esc(e.command) + '</td>';
        html += '<td>' + e.attempts + '/' + e.max_retries + '</td>';
        html += '<td title="' + esc(e.error || '') + '">' + esc((e.error || '').slice(0, 60)) + '</td>';
        html += '<td>' + fmtDate(e.failed_at) + '</td>';
        html += '</tr>';
      }
      html += '</tbody></table>';
      document.getElementById('dlq-table').innerHTML = html;
    }

    function esc(s) {
      return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
    }

    function fmtDate(iso) {
      if (!iso) return '-';
      try { return new Date(iso).toLocaleString(); } catch { return iso; }
    }

    // Filter buttons
    document.getElementById('filters').addEventListener('click', (e) => {
      if (!e.target.classList.contains('filter-btn')) return;
      document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
      e.target.classList.add('active');
      currentFilter = e.target.dataset.state;
      fetchJobs();
    });

    // Data fetching
    async function fetchAll() {
      try {
        const [statusRes, dlqRes] = await Promise.all([
          fetch('/api/status'),
          fetch('/api/dlq'),
        ]);
        renderStats(await statusRes.json());
        renderDLQ(await dlqRes.json());
        fetchJobs();
      } catch (err) {
        console.error('Fetch error:', err);
      }
    }

    async function fetchJobs() {
      try {
        const url = currentFilter ? '/api/jobs?state=' + currentFilter : '/api/jobs';
        const res = await fetch(url);
        renderJobs(await res.json());
      } catch (err) {
        console.error('Fetch jobs error:', err);
      }
    }

    // Initial load + auto-refresh
    fetchAll();
    setInterval(fetchAll, 3000);
  </script>
</body>
</html>`;
}
