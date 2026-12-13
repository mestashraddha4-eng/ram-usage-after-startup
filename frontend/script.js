const API = "";
const $ = (id) => document.getElementById(id);
let systemChart, processChart, selectedPid = null, refreshTimer = null;
const labels = [];
const systemRam = [], systemCpu = [];
const maxPoints = 30;
let processOptions = [];
let simTimer = null;

Chart.defaults.color = "#8e9bb4";
Chart.defaults.font.family = "DM Sans";
Chart.defaults.plugins.legend.labels.usePointStyle = true;

function makeSystemChart() {
  const ctx = $("systemChart").getContext("2d");
  systemChart = new Chart(ctx, {
    type: "line",
    data: { labels, datasets: [
      {label:"RAM used (GB)",data:systemRam,borderColor:"#5b9cff",backgroundColor:"#5b9cff22",fill:true,tension:.35,pointRadius:0,yAxisID:"y"},
      {label:"CPU usage (%)",data:systemCpu,borderColor:"#a78bfa",backgroundColor:"#a78bfa",tension:.35,pointRadius:0,yAxisID:"y1"}
    ]},
    options: {responsive:true,maintainAspectRatio:false,interaction:{mode:"index",intersect:false},
      plugins:{legend:{position:"bottom",labels:{boxWidth:8,padding:18}}},
      scales:{x:{grid:{color:"#202b40"},ticks:{maxTicksLimit:8}},y:{beginAtZero:true,grid:{color:"#202b40"},title:{display:true,text:"RAM (GB)"}},y1:{beginAtZero:true,max:100,position:"right",grid:{drawOnChartArea:false},title:{display:true,text:"CPU (%)"}}}}
  });
}
function makeProcessChart() {
  processChart = new Chart($("processChart"), {
    type:"line", data:{labels:[],datasets:[{label:"RAM (MB)",data:[],borderColor:"#32d6a0",backgroundColor:"#32d6a022",fill:true,tension:.35,pointRadius:2}]},
    options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false}},scales:{x:{grid:{color:"#202b40"},ticks:{maxTicksLimit:5}},y:{beginAtZero:true,grid:{color:"#202b40"}}}}
  });
}
function mb(value) { return `${Number(value).toLocaleString("en-US",{maximumFractionDigits:0})} MB`; }
function addPoint(label, ram, cpu) {
  labels.push(label); systemRam.push(ram); systemCpu.push(cpu);
  if(labels.length>maxPoints){labels.shift();systemRam.shift();systemCpu.shift();}
  systemChart.update("none");
}
async function getJson(path) {
  const response = await fetch(`${API}${path}`);
  if(!response.ok) throw new Error(`Request failed: ${response.status}`);
  return response.json();
}
async function loadSummary() {
  const data = await getJson("/api/summary");
  $("totalRam").textContent = mb(data.total_mb);
  $("usedRam").textContent = mb(data.used_mb);
  $("availableRam").textContent = mb(data.available_mb);
  $("ramPercent").textContent = `${data.percent.toFixed(1)}% of total memory`;
  $("cpuUsage").textContent = `${data.cpu_percent.toFixed(1)}%`;
  $("updated").textContent = `Updated ${new Date(data.updated_at).toLocaleTimeString()}`;
  addPoint(new Date().toLocaleTimeString(), data.used_mb/1024, data.cpu_percent);
}
async function loadProcesses() {
  const list = await getJson("/api/processes");
  $("processCount").textContent = `${list.length} processes`;
  $("processTable").innerHTML = list.slice(0,30).map(p => `
    <tr data-pid="${p.pid}" title="Click to graph this process">
      <td>${escapeHtml(p.name)}</td><td>${p.pid}</td><td>${p.memory_mb.toLocaleString()}</td><td>${p.cpu_percent.toFixed(1)}%</td>
    </tr>`).join("") || '<tr><td colspan="4" class="empty">No process data available.</td></tr>';
  $("processTable").querySelectorAll("tr[data-pid]").forEach(row => {
    row.addEventListener("click", () => selectProcess(Number(row.dataset.pid)));
  });
  const current = new Set(list.map(p => String(p.pid)));
  const select = $("processSelect");
  const previous = select.value;
  select.innerHTML = '<option value="">Select a process</option>' + list.slice(0,60).map(p =>
    `<option value="${p.pid}">${escapeHtml(p.name)} (PID ${p.pid})</option>`).join("");
  if(previous && current.has(previous)) select.value = previous;
  else if(selectedPid && current.has(String(selectedPid))) select.value = String(selectedPid);
  if(select.value) await loadProcessHistory(Number(select.value));
}
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
async function selectProcess(pid) {
  selectedPid = pid; $("processSelect").value = String(pid); await loadProcessHistory(pid);
}
async function loadProcessHistory(pid) {
  selectedPid = pid;
  try {
    const rows = await getJson(`/api/process-history/${pid}?limit=30`);
    processChart.data.labels = rows.map(r => new Date(r.recorded_at).toLocaleTimeString());
    processChart.data.datasets[0].data = rows.map(r => r.memory_mb);
    processChart.update();
    const name = rows.length ? rows[rows.length-1].name : `PID ${pid}`;
    $("processFoot").textContent = rows.length ? `${name} · ${rows.length} recorded samples. New samples are saved every 5 seconds.` : "History is being collected. Wait a few seconds and select this application again.";
  } catch(e) { $("processFoot").textContent = "Could not load this process history."; }
}
async function refresh() {
  try {
    await loadSummary();
    await loadProcesses();
    $("connection").textContent = "Connected · Live";
    $("connection").style.color = "#32d6a0";
  } catch (error) {
    $("connection").textContent = "Backend not connected";
    $("connection").style.color = "#ffb45c";
    console.error(error);
  }
}
$("processSelect").addEventListener("change", e => {
  if(e.target.value) selectProcess(Number(e.target.value));
});
makeSystemChart(); makeProcessChart();
refresh(); refreshTimer = setInterval(refresh, 5000);

// Startup simulation: values are illustrative, taken from the supplied PPT.
const stages = [
  ["Power ON",0,"RAM is initially empty in this simplified model."],
  ["BIOS / UEFI + POST",0,"Firmware tests RAM and detects hardware."],
  ["Bootloader",50,"A small boot program is copied into RAM."],
  ["Kernel loads",1024,"Kernel and page tables are loaded."],
  ["Services start",2048,"Background services and login screen start."],
  ["Desktop ready",4000,"Startup applications launch and file cache fills spare RAM."]
];
function renderStages(active=-1) {
  $("stageList").innerHTML = stages.map((s,i)=>`<div class="stage ${i<=active?"done":""}"><b>${i+1}. ${s[0]}</b><span>${s[1].toLocaleString()} MB · ${s[2]}</span></div>`).join("");
}
function updateSimulation(used) {
  $("simUsed").textContent = mb(used);
  $("simFree").textContent = mb(8192-used);
  $("simBar").style.width = `${Math.min(100,used/8192*100)}%`;
}
renderStages();
$("startSimulation").addEventListener("click", () => {
  clearInterval(simTimer);
  let index=0;
  $("startSimulation").disabled=true;
  $("simStatus").textContent="Simulation running...";
  const runStage=()=>{
    const stage=stages[index];
    renderStages(index); updateSimulation(stage[1]);
    $("simStatus").textContent=`Stage ${index+1} of ${stages.length}: ${stage[0]}`;
    index++;
    if(index>=stages.length){
      clearInterval(simTimer); $("startSimulation").disabled=false;
      $("simStatus").textContent="Simulation complete · Desktop ready";
    }
  };
  runStage(); simTimer=setInterval(runStage,1400);
});
$("resetSimulation").addEventListener("click",()=>{
  clearInterval(simTimer); $("startSimulation").disabled=false;
  renderStages(-1); updateSimulation(0); $("simStatus").textContent="Ready to simulate";
});
