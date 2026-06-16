# AeroCompress - High-Performance PDF Compressor

A dual-mode, high-performance PDF compression project featuring a client-side WebAssembly Web application and a standalone Python Desktop GUI application.

---

## 🚀 Features

### 1. Web Application (WASM-powered)
- **Zero-Server Processing**: Completely client-side compression using WebAssembly, ensuring 100% data privacy.
- **High Performance**: Built on top of **MuPDF** compiled to WebAssembly via Emscripten.
- **Modern UI**: Smooth drag-and-drop dropzone with glassmorphism design, real-time compression progress, and statistics.
- **Optimized Memory**: Multi-threaded execution using Web Workers with zero-copy array buffer transfers.

### 2. Desktop Application (Python & Ghostscript)
- **Tkinter GUI**: A clean, native desktop window for selecting files and setting compression profiles.
- **Ghostscript Engine**: Utilizes Ghostscript's standard post-processing profiles (`screen`, `ebook`, `printer`, `prepress`) for tailored compression.
- **Real-time Statistics**: Shows size reduction details (original vs. compressed, and percentage decrease).

---

## 🛠️ Project Structure

- `core_compressor.c` — Core compression routine utilizing MuPDF static libraries.
- `build_wasm.sh` — Compiles the C routine to Emscripten WebAssembly target.
- `worker.js` — Web worker handling the WASM lifecycle and filesystem mount/compression jobs.
- `app.js` — Main frontend logic coordinating the UI, drag-and-drop, and Worker messaging.
- `index.html` & `index.css` — High-fidelity premium user interface styling.
- `server.js` — Simple Node.js local development server (supports COOP/COEP headers).
- `pdf_compressor.py` — Tkinter-based desktop GUI utility wrapping Ghostscript.

---

## ⚙️ Setting Up & Running

### Running the Web Application

#### Prerequisites
- Node.js (v16+)
- *Optional (to rebuild WASM)*: Emscripten SDK (emsdk) and MuPDF static libraries.

#### 1. Install Dependencies
```bash
npm install
```

#### 2. Start the Server
Run the local dev server to host the web application:
```bash
npm start
```
This runs the server at [http://localhost:8080](http://localhost:8080) (or ports configured in `server.js`).

#### 3. Rebuilding WebAssembly
To recompile the C core (`core_compressor.c`), ensure you have Emscripten active, then run:
```bash
./build_wasm.sh
```

---

### Running the Desktop Application

#### Prerequisites
- Python 3.x
- Ghostscript installed and added to your system's PATH.

#### Execution
Simply launch the Python script:
```bash
python pdf_compressor.py
```

---

## 📄 License
This project is licensed under the ISC License.
