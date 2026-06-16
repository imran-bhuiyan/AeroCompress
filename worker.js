// worker.js - Virtual Filesystem Management & WASM Execution Loop
importScripts('./dist/pdf_engine.js'); // Ingest the JS glue code produced by emcc

self.onmessage = async function(e) {
    const { fileBuffer, targetDpi } = e.data;
    
    // Convert incoming transferred ArrayBuffer to a typed view for the WASM sandbox
    const inputUint8Array = new Uint8Array(fileBuffer);
    
    try {
        // Post thread init status back to UI
        self.postMessage({ status: "PROGRESS_UPDATE", percent: 10, message: "Worker thread active. Loading WASM runtime..." });
        
        // Wait until the Emscripten runtime module is completely instantiated
        // We override print and printErr to capture C core printf stdout streams
        const module = await self.Module({
            print: function(text) {
                console.log(`[WASM Core Stdout] ${text}`);
                
                // Real-time intercept log progress tracking:
                // Map intermediate milestones into explicit numeric progress boundaries
                if (text.includes("Booted")) {
                    self.postMessage({ status: "PROGRESS_UPDATE", percent: 20, message: "PDF Engine booted successfully." });
                } else if (text.includes("Total PDF dictionary objects")) {
                    self.postMessage({ status: "PROGRESS_UPDATE", percent: 50, message: "Parsing dictionary catalog objects..." });
                } else if (text.includes("Downsampling image")) {
                    self.postMessage({ status: "PROGRESS_UPDATE", percent: 75, message: "Optimizing and downsampling image streams..." });
                } else if (text.includes("Rebuilding cross-reference")) {
                    self.postMessage({ status: "PROGRESS_UPDATE", percent: 90, message: "Rebuilding cross-reference tables & garbage collecting..." });
                } else if (text.includes("completed")) {
                    self.postMessage({ status: "PROGRESS_UPDATE", percent: 95, message: "Completing processing loop..." });
                }
            },
            printErr: function(text) {
                console.warn(`[WASM Core Stderr] ${text}`);
            }
        }); 
        
        const inFilename = "source_document.pdf";
        const outFilename = "compressed_document.pdf";
        
        self.postMessage({ status: "PROGRESS_UPDATE", percent: 35, message: "Mounting raw bytes into virtual file system..." });
        
        // 1. Mount raw bytes into the Emscripten MEMFS (InMemory Virtual Filesystem)
        module.FS.writeFile(inFilename, inputUint8Array);
        
        // 2. Prepare parameters to mimic traditional C command-line arguments
        // e.g., command: pdf_engine -r 150 source_document.pdf compressed_document.pdf
        const args = ["-r", targetDpi.toString(), inFilename, outFilename];
        
        // 3. Invoke the main function entry point compiled from C
        module.callMain(args);
        
        // 4. Retrieve the processed output stream from the virtual filesystem
        const optimizedBytes = module.FS.readFile(outFilename);
        
        // 5. Transfer memory back to the main UI thread (Zero-copy optimization)
        self.postMessage({
            status: "SUCCESS",
            payload: optimizedBytes.buffer
        }, [optimizedBytes.buffer]);
        
        // 6. Explicit Cleanup Sequence (Crucial to prevent tab-crashing OOM leaks)
        module.FS.unlink(inFilename);
        module.FS.unlink(outFilename);
        
        console.log("[Worker] Cleanup completed. Virtual file system paths unlinked successfully.");
        
    } catch (error) {
        console.error("WASM Execution Fault:", error);
        self.postMessage({ status: "ERROR", message: error.toString() });
    }
};
