// ======= DATA =========
let tasks = [];
let chart;      // Chart.js instance

// ======= HELPERS =====
const $ = sel => document.querySelector(sel);
const ganttColours = pid => `hsl(${(pid * 61) % 360} 70% 50%)`;

function getAlgo()      { return $('input[name="algo"]:checked').value; }
function getQuantum()   { return +$('#quantum').value || 1; }
function showQuantumIfRR() {
  $('#quantumWrap').classList.toggle('hidden', getAlgo() !== 'RR');
}

// ======= ALGORITHMS ===
function fcfs(list) {
  const sorted = [...list].sort((a,b)=>a.arrival-b.arrival);
  let time = 0, gantt=[];
  const done = sorted.map(p=>{
    const start = Math.max(time, p.arrival);
    const ct    = start + p.burst;
    gantt.push({pid:p.id, start, end:ct});
    time = ct;
    return {...p, start, ct, tat: ct-p.arrival, wt: start-p.arrival};
  });
  return {done, gantt};
}

function sjf(list, longest=false) {
  const proc=[...list].sort((a,b)=>a.arrival-b.arrival);
  let time=0, completed=[], gantt=[];
  while (proc.length) {
    const ready=proc.filter(p=>p.arrival<=time);
    if(!ready.length){ time=proc[0].arrival; continue; }
    ready.sort((a,b)=> longest? b.burst-a.burst : a.burst-b.burst);
    const p=ready[0];
    proc.splice(proc.indexOf(p),1);
    const start=time, ct=start+p.burst;
    completed.push({...p,start,ct,tat:ct-p.arrival,wt:start-p.arrival});
    gantt.push({pid:p.id,start,end:ct});
    time=ct;
  }
  return {done:completed,gantt};
}

function prioritySched(list){
  const proc=[...list].sort((a,b)=>a.arrival-b.arrival);
  let time=0, completed=[], gantt=[];
  while(proc.length){
    const ready=proc.filter(p=>p.arrival<=time);
    if(!ready.length){ time=proc[0].arrival; continue;}
    ready.sort((a,b)=>a.priority-b.priority); // lower = higher priority
    const p=ready[0];
    proc.splice(proc.indexOf(p),1);
    const start=time, ct=start+p.burst;
    completed.push({...p,start,ct,tat:ct-p.arrival,wt:start-p.arrival});
    gantt.push({pid:p.id,start,end:ct});
    time=ct;
  }
  return {done:completed,gantt};
}

function rr(list,q){
  const proc=[...list].sort((a,b)=>a.arrival-b.arrival);
  const ready=[], gantt=[], completed=[];
  let time=proc[0]?.arrival||0;

  while(proc.length||ready.length){
    while(proc.length && proc[0].arrival<=time) ready.push(proc.shift());
    if(!ready.length){ time=proc[0].arrival; continue; }

    const p=ready.shift();
    const exec=Math.min(q,p.rem);
    const start=time, end=time+exec;
    gantt.push({pid:p.id,start,end});
    p.rem-=exec; time=end;

    while(proc.length && proc[0].arrival<=time) ready.push(proc.shift());
    if(p.rem>0) ready.push(p);
    else{
      const ct=time;
      completed.push({...p,start:p.firstStart??start,ct,
        tat:ct-p.arrival,wt:(ct-p.arrival-p.burst)});
    }
  }
  return {done:completed,gantt};
}

function preemptive(list, shortest=true){
  const proc=list.map(p=>({...p,rem:p.burst}));
  const gantt=[];
  let time=Math.min(...proc.map(p=>p.arrival));
  let lastPid=null;
  while(proc.some(p=>p.rem>0)){
    const ready=proc.filter(p=>p.arrival<=time && p.rem>0);
    if(!ready.length){ time++; continue; }
    ready.sort((a,b)=>{
      return shortest? a.rem-b.rem || a.arrival-b.arrival
                     : b.rem-a.rem || a.arrival-b.arrival;
    });
    const p=ready[0];
    if(lastPid!==p.id) gantt.push({pid:p.id,start:time});
    p.rem--; time++; lastPid=p.id;
    if(p.rem===0){
      const seg=gantt[gantt.length-1];
      seg.end=time;
      p.ct=time;
      p.tat=time-p.arrival;
      p.wt=p.tat-p.burst;
    }
  }
  // close last segment if not closed
  if(gantt[gantt.length-1].end==null) gantt[gantt.length-1].end=time;
  return {done:proc.map(p=>({...p})),gantt};
}

// Master scheduler
function schedule(algo,list,q){
  switch(algo){
    case 'FCFS': return fcfs(list);
    case 'SJF':  return sjf(list);
    case 'LJF':  return sjf(list,true);
    case 'PR':   return prioritySched(list);
    case 'RR':   return rr(list.map(p=>({...p,rem:p.burst,firstStart:null})),q);
    case 'SRTF': return preemptive(list,true);
    case 'LRTF': return preemptive(list,false);
  }
}

// ======= RENDERING ===
function renderTable(done){
  const tbody=$('#taskTable'); tbody.innerHTML='';
  done.forEach((p,i)=>{
    const tr=document.createElement('tr');
    tr.innerHTML=`
      <td class="border px-2">${p.id}</td>
      <td class="border px-2">${p.arrival}</td>
      <td class="border px-2">${p.burst}</td>
      <td class="border px-2">${p.priority??'–'}</td>
      <td class="border px-2">${p.start??'–'}</td>
      <td class="border px-2">${p.ct??'–'}</td>
      <td class="border px-2">${p.tat??'–'}</td>
      <td class="border px-2">${p.wt??'–'}</td>
      <td class="border px-2 text-center">
        <button data-idx="${i}" class="text-red-500">✕</button>
      </td>`;
    tbody.appendChild(tr);
  });
  // delete buttons
  tbody.querySelectorAll('button').forEach(btn=>{
    btn.onclick=()=>{ tasks.splice(+btn.dataset.idx,1); renderTasksOnly(); };
  });
}

function drawGantt(gantt){
  const ctx=$('#ganttChart').getContext('2d');
  if(chart) chart.destroy();

  // each segment is its own bar (transparent offset + coloured run)
  const labels=gantt.map((_,i)=>` `); // empty labels to keep spacing even
  const offsets=gantt.map(s=>s.start);
  const durations=gantt.map(s=>s.end-s.start);
  const colours=gantt.map(s=>ganttColours(s.pid));

  chart=new Chart(ctx,{
    type:'bar',
    data:{
      labels,
      datasets:[
        {label:'offset',data:offsets,backgroundColor:'transparent'},
        {label:'run',data:durations,backgroundColor:colours}
      ]
    },
    options:{
      indexAxis:'y',
      responsive:true,
      scales:{x:{stacked:true},y:{stacked:true,ticks:{display:false}}},
      plugins:{legend:{display:false}}
    }
  });
}

// helper to re‑render table only (no schedule)
function renderTasksOnly(){
  renderTable(tasks.map(t=>({...t})));
  if(chart){ chart.destroy(); chart=null; }
}

// ======= EVENT HANDLERS ===
$('#taskForm').onsubmit=e=>{
  e.preventDefault();
  const arrival=+$('#arrival').value;
  const burst=+$('#burst').value;
  const priority=$('#priority').value? +$('#priority').value : null;
  tasks.push({id:tasks.length+1,arrival,burst,priority});
  e.target.reset();
  renderTasksOnly();
};

$('#visualiseBtn').onclick=()=>{
  if(!tasks.length) return;
  const algo=getAlgo();
  const quantum=getQuantum();
  const {done,gantt}=schedule(algo,tasks.map(t=>({...t})),quantum);
  // update global tasks with finished metrics for delete consistency
  tasks=done.map(({id,arrival,burst,priority})=>({id,arrival,burst,priority}));
  renderTable(done);
  drawGantt(gantt);
};

$('#resetBtn').onclick=()=>{ tasks=[]; renderTasksOnly(); };

document.querySelectorAll('input[name="algo"]').forEach(r=>{
  r.onchange=showQuantumIfRR;
});
showQuantumIfRR(); // initial toggle
