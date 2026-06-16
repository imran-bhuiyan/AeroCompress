// DOM Selectors
const dropzone = document.getElementById('dropzone');
const fileInput = document.getElementById('file-input');
const qualityCards = document.querySelectorAll('.quality-card');
const queuePanel = document.getElementById('queue-panel');
const queueList = document.getElementById('queue-list');
const clearCompletedBtn = document.getElementById('clear-completed-btn');
const startCompressionBtn = document.getElementById('start-compression-btn');

// State Variables
let selectedQuality = 'screen';
const activeObjectURLs = new Set();
const stagedFiles = new Map(); // Global staged files cache: [fileId] -> { file, buffer }
let activeCompressionsCount = 0; // Track running compression jobs

// Hard client-side size threshold to prevent 32-bit WASM space crash (150MB limit)
const MAX_PAYLOAD_LIMIT_BYTES = 150 * 1024 * 1024; 

// Initialize Application
function init() {
  setupQualitySelector();
  setupDragAndDrop();
  setupClickTrigger();
  setupClearCompletedAction();
  setupStartCompressionAction();
}

// Compression Profile Selector UI Action
function setupQualitySelector() {
  qualityCards.forEach(card => {
    card.addEventListener('click', () => {
      // Remove active class from all cards
      qualityCards.forEach(c => c.classList.remove('active'));
      // Add active class to clicked card
      card.classList.add('active');
      
      const radioInput = card.querySelector('input[type="radio"]');
      if (radioInput) {
        radioInput.checked = true;
        selectedQuality = radioInput.value;
        console.log(`[AeroCompress] Compression profile set to: ${selectedQuality}`);
      }
    });
  });
}

// HTML5 Drag and Drop Event Binding
function setupDragAndDrop() {
  ['dragenter', 'dragover'].forEach(eventName => {
    dropzone.addEventListener(eventName, (e) => {
      e.preventDefault();
      e.stopPropagation();
      dropzone.classList.add('dragover');
    }, false);
  });

  ['dragleave', 'drop'].forEach(eventName => {
    dropzone.addEventListener(eventName, (e) => {
      e.preventDefault();
      e.stopPropagation();
      dropzone.classList.remove('dragover');
    }, false);
  });

  dropzone.addEventListener('drop', (e) => {
    const dt = e.dataTransfer;
    const files = dt.files;
    if (files.length > 0) {
      handleFileSelection(files);
    }
  }, false);
}

// Click to Browse Setup
function setupClickTrigger() {
  dropzone.addEventListener('click', () => {
    fileInput.click();
  });

  fileInput.addEventListener('change', (e) => {
    if (e.target.files.length > 0) {
      handleFileSelection(e.target.files);
    }
  });
}

// Clear Completed Row elements from DOM
function setupClearCompletedAction() {
  clearCompletedBtn.addEventListener('click', () => {
    const finishedRows = queueList.querySelectorAll('.complete-row, .error-row');
    finishedRows.forEach(row => {
      // Revoke any custom download URLs to prevent memory bloat
      const downloadBtn = row.querySelector('.row-download-btn');
      if (downloadBtn && downloadBtn.href) {
        URL.revokeObjectURL(downloadBtn.href);
        activeObjectURLs.delete(downloadBtn.href);
      }
      row.remove();
      // Remove from global cache Map
      stagedFiles.delete(row.id);
    });
    
    // Toggle overall queue panel display if empty
    if (queueList.children.length === 0) {
      queuePanel.classList.add('hidden');
      clearCompletedBtn.classList.add('hidden');
    }
    
    updateStartButtonState();
  });
}

// Wire up start button callback for staged optimization execution
function setupStartCompressionAction() {
  startCompressionBtn.addEventListener('click', () => {
    if (stagedFiles.size === 0) {
      alert('No files currently staged in queue. Drop or select PDF files first.');
      return;
    }

    activeCompressionsCount = stagedFiles.size;
    startCompressionBtn.disabled = true;
    startCompressionBtn.textContent = 'Compressing...';

    // Map chosen compression profile to DPI
    let targetDpi = 150;
    if (selectedQuality === 'screen') {
      targetDpi = 72;
    } else if (selectedQuality === 'ebook') {
      targetDpi = 150;
    } else if (selectedQuality === 'print') {
      targetDpi = 300;
    }

    console.log(`[AeroCompress] Triggering optimization for ${stagedFiles.size} staged document(s) at ${targetDpi} DPI.`);

    // Loop staged map entries
    stagedFiles.forEach((item, fileId) => {
      // Fetch visual row container and reset state in case of re-runs
      const queueItem = document.getElementById(fileId);
      if (!queueItem) return;

      // Reset row styles, indicators and download button holders
      queueItem.className = 'queue-item';
      
      const statusBadge = document.getElementById(`${fileId}-status`);
      const progressBar = document.getElementById(`${fileId}-progress-bar`);
      const arrowNode = document.getElementById(`${fileId}-arrow`);
      const compSizeNode = document.getElementById(`${fileId}-comp-size`);
      const savingsNode = document.getElementById(`${fileId}-savings`);
      const actionsContainer = document.getElementById(`${fileId}-actions`);
      const origSizeNode = document.getElementById(`${fileId}-orig-size`);

      statusBadge.textContent = 'Queued';
      progressBar.style.width = '0%';
      arrowNode.classList.add('hidden');
      
      compSizeNode.textContent = '--';
      compSizeNode.classList.add('hidden');
      
      savingsNode.textContent = '--';
      savingsNode.classList.add('hidden');
      
      origSizeNode.textContent = formatBytes(item.file.size, 2);

      // Clean up previous links if any
      const existingBtn = actionsContainer.querySelector('.row-download-btn');
      if (existingBtn && existingBtn.href) {
        URL.revokeObjectURL(existingBtn.href);
        activeObjectURLs.delete(existingBtn.href);
      }
      actionsContainer.innerHTML = '';

      // Fire off worker thread
      runCompression(fileId, item, targetDpi);
    });
  });
}

// Handle multiple incoming concurrent files
function handleFileSelection(fileList) {
  const files = Array.from(fileList);
  if (files.length === 0) return;

  // Reveal the processing queue container
  queuePanel.classList.remove('hidden');
  startCompressionBtn.classList.remove('hidden');
  
  const count = stagedFiles.size;
  if (count === 1) {
    startCompressionBtn.textContent = 'Compress 1 File';
  } else {
    startCompressionBtn.textContent = `Compress ${count} Files`;
  }

  files.forEach(file => {
    // Basic file checks
    if (file.type !== 'application/pdf' && !file.name.endsWith('.pdf')) {
      alert(`Invalid format: "${file.name}" is not a PDF file. Skipping.`);
      return;
    }

    if (file.size > MAX_PAYLOAD_LIMIT_BYTES) {
      alert(`Payload warning: "${file.name}" exceeds the 150MB WebAssembly memory isolation ceiling. Skipping.`);
      return;
    }

    // Append to DOM queue in a staged state
    addFileToQueue(file);
  });
}

// Update start compression button dynamic count and visibility
function updateStartButtonState() {
  if (startCompressionBtn.disabled) return;
  const count = stagedFiles.size;
  if (count === 0) {
    startCompressionBtn.classList.add('hidden');
  } else {
    startCompressionBtn.classList.remove('hidden');
    if (count === 1) {
      startCompressionBtn.textContent = 'Compress 1 File';
    } else {
      startCompressionBtn.textContent = `Compress ${count} Files`;
    }
  }
}

// Batch Input & Concurrency Pool dynamic setup
function addFileToQueue(file) {
  // Generate a unique ID to identify elements in the DOM
  const fileId = 'pdf-' + Math.random().toString(36).substr(2, 9);
  
  // Append new item structure to list
  const queueItem = document.createElement('div');
  queueItem.className = 'queue-item';
  queueItem.id = fileId;
  queueItem.innerHTML = `
    <div class="row-header">
      <span class="row-filename" title="${file.name}">${file.name}</span>
      <span class="row-status-badge" id="${fileId}-status">Staging...</span>
    </div>
    <div class="row-progress-container">
      <div class="row-progress-bar" id="${fileId}-progress-bar" style="width: 5%"></div>
    </div>
    <div class="row-footer">
      <div class="comparison-matrix">
        <span class="matrix-label">Original:</span>
        <span class="matrix-val" id="${fileId}-orig-size">${formatBytes(file.size)}</span>
        <span class="matrix-arrow hidden" id="${fileId}-arrow">→</span>
        <span class="matrix-val hidden" id="${fileId}-comp-size">--</span>
        <span class="matrix-savings hidden" id="${fileId}-savings">--</span>
      </div>
      <div class="row-actions" id="${fileId}-actions">
        <!-- Download button goes here -->
      </div>
    </div>
  `;
  queueList.appendChild(queueItem);

  const statusBadge = document.getElementById(`${fileId}-status`);
  const progressBar = document.getElementById(`${fileId}-progress-bar`);

  // Read array buffer asynchronously and cache it in the staged Map
  file.arrayBuffer().then(buffer => {
    stagedFiles.set(fileId, { file, buffer });
    statusBadge.textContent = 'Staged';
    progressBar.style.width = '0%';
    console.log(`[AeroCompress] Staged: "${file.name}" in execution map.`);
    updateStartButtonState();
  }).catch(err => {
    console.error(`[AeroCompress] Ingress staging failed for ${file.name}:`, err);
    statusBadge.textContent = 'Stage Fail';
    progressBar.style.width = '100%';
    queueItem.classList.add('error-row');
  });
}

// Spawn isolated dynamic Worker instance to process files in parallel
function runCompression(fileId, item, targetDpi) {
  const queueItem = document.getElementById(fileId);
  const statusBadge = document.getElementById(`${fileId}-status`);
  const progressBar = document.getElementById(`${fileId}-progress-bar`);
  const arrowNode = document.getElementById(`${fileId}-arrow`);
  const compSizeNode = document.getElementById(`${fileId}-comp-size`);
  const savingsNode = document.getElementById(`${fileId}-savings`);
  const actionsContainer = document.getElementById(`${fileId}-actions`);

  console.log(`[AeroCompress] Initializing worker thread pool for staged ID: ${fileId}`);
  const worker = new Worker('worker.js');

  worker.onmessage = function(event) {
    const response = event.data;

    if (response.status === 'PROGRESS_UPDATE') {
      // Smoothly map real-time stdout streams to UI bars
      statusBadge.textContent = response.message;
      progressBar.style.width = `${response.percent}%`;
    } 
    else if (response.status === 'SUCCESS') {
      console.log(`[AeroCompress] Worker pipeline success for staged item: ${item.file.name}`);
      
      // Zero-copy binary buffer handoff from thread response
      const compressedBuffer = response.payload;
      const compressedSize = compressedBuffer.byteLength;

      // Update row indicators
      queueItem.classList.add('complete-row');
      statusBadge.textContent = 'Complete';
      progressBar.style.width = '100%';

      // Calculate formatting metrics
      const formattedOriginalSize = formatBytes(item.file.size, 2);
      const formattedCompressedSize = formatBytes(compressedSize, 2);
      const reduction = (100 - (compressedSize / item.file.size * 100)).toFixed(1);
      
      const origSizeNode = document.getElementById(`${fileId}-orig-size`);
      if (origSizeNode) {
        origSizeNode.textContent = formattedOriginalSize;
      }
      arrowNode.classList.remove('hidden');
      compSizeNode.textContent = formattedCompressedSize;
      compSizeNode.classList.remove('hidden');
      
      savingsNode.textContent = `${reduction}% Saved`;
      savingsNode.classList.remove('hidden');

      // Create compressed Blob
      const blob = new Blob([compressedBuffer], { type: 'application/pdf' });

      // Extract base filename and append _compressed.pdf
      const dotIndex = item.file.name.lastIndexOf('.');
      const baseName = dotIndex !== -1 ? item.file.name.substring(0, dotIndex) : item.file.name;
      const downloadName = `${baseName}_compressed.pdf`;

      const saveBtn = document.createElement('button');
      saveBtn.className = 'row-download-btn';
      saveBtn.innerHTML = `
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <polyline points="7 10 12 15 17 10" />
          <line x1="12" y1="15" x2="12" y2="3" />
        </svg>
        Save As...
      `;
      saveBtn.addEventListener('click', async () => {
        await saveFileHelper(blob, downloadName);
      });
      actionsContainer.appendChild(saveBtn);

      // Cleanly terminate worker thread once download payload handle is generated
      worker.terminate();
      console.log(`[AeroCompress] Terminated Worker for ${fileId}. Thread pool freed.`);
      
      // Reveal clear completed button
      clearCompletedBtn.classList.remove('hidden');

      activeCompressionsCount--;
      if (activeCompressionsCount <= 0) {
        activeCompressionsCount = 0;
        startCompressionBtn.disabled = false;
        updateStartButtonState();
      }
    } 
    else if (response.status === 'ERROR') {
      console.error(`[AeroCompress] Worker execution error on ${item.file.name}:`, response.message);
      
      queueItem.classList.add('error-row');
      statusBadge.textContent = 'Failed';
      progressBar.style.width = '100%';
      
      // Cleanly terminate thread pool link
      worker.terminate();
      clearCompletedBtn.classList.remove('hidden');

      activeCompressionsCount--;
      if (activeCompressionsCount <= 0) {
        activeCompressionsCount = 0;
        startCompressionBtn.disabled = false;
        updateStartButtonState();
      }
    }
  };

  worker.onerror = function(err) {
    console.error(`[AeroCompress] Dynamic thread script error for ${item.file.name}:`, err);
    queueItem.classList.add('error-row');
    statusBadge.textContent = 'Failed';
    progressBar.style.width = '100%';
    
    worker.terminate();
    clearCompletedBtn.classList.remove('hidden');

    activeCompressionsCount--;
    if (activeCompressionsCount <= 0) {
      activeCompressionsCount = 0;
      startCompressionBtn.disabled = false;
      updateStartButtonState();
    }
  };

  // Convert File object buffer copy to prevent detaching master copy in the cache Map
  // Slicing the master arraybuffer creates a detached clone, preserving original buffer memory
  const bufferCopy = item.buffer.slice(0);
  
  statusBadge.textContent = 'Queued';
  progressBar.style.width = '5%';

  // Transfer cloned copy of buffer
  worker.postMessage({
    fileBuffer: bufferCopy,
    targetDpi: targetDpi
  }, [bufferCopy]);

  console.log(`[AeroCompress] Dispatched sliced buffer copy of ${bufferCopy.byteLength} bytes to worker thread.`);
}

// Utility: Byte formatting helper
function formatBytes(bytes, decimals = 2) {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return (bytes / Math.pow(k, i)).toFixed(dm) + ' ' + sizes[i];
}

// File System Access API Save Dialog helper with fallback
async function saveFileHelper(blob, suggestedName) {
  if ('showSaveFilePicker' in window) {
    try {
      const handle = await window.showSaveFilePicker({
        suggestedName: suggestedName,
        types: [{
          description: 'PDF Documents',
          accept: {
            'application/pdf': ['.pdf']
          }
        }]
      });
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      console.log(`[AeroCompress] File saved successfully via File System Access API: ${suggestedName}`);
      return true;
    } catch (err) {
      if (err.name === 'AbortError') {
        console.log('[AeroCompress] Save dialog operation cancelled by user.');
        return true;
      }
      console.warn('[AeroCompress] showSaveFilePicker failed, executing standard fallback:', err);
    }
  }

  // Legacy fallback for browsers without File System Access API support
  const downloadURL = URL.createObjectURL(blob);
  const tempLink = document.createElement('a');
  tempLink.href = downloadURL;
  tempLink.download = suggestedName;
  document.body.appendChild(tempLink);
  tempLink.click();
  document.body.removeChild(tempLink);
  setTimeout(() => URL.revokeObjectURL(downloadURL), 10000);
  return false;
}

// Initialize on page load
window.addEventListener('DOMContentLoaded', init);
