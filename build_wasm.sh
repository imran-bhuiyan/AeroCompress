#!/bin/bash
# build_wasm.sh - Automated compilation pipeline linking MuPDF static libraries

echo "Initializing Emscripten compilation toolchain..."

# Ensure emcc is available in the environment path
if ! command -v emcc &> /dev/null; then
    echo "CRITICAL ERROR: Emscripten SDK (emcc) not detected. Ensure EMSDK environment is sourced."
    exit 1
fi

# Define path to the MuPDF library dependency
MUPDF_DIR=${MUPDF_DIR:-"./thirdparty/mupdf"}

# Create target output directory
mkdir -p dist

echo "Compiling core_compressor.c with MuPDF static libraries..."

# Run high-optimization compilation
# Linking static libraries: -lmupdf -lmupdf-third
# Setting header directories: -I$MUPDF_DIR/include
# Setting library search paths: -L$MUPDF_DIR/build/wasm
emcc core_compressor.c \
    -O3 \
    -I"$MUPDF_DIR/include" \
    -L"$MUPDF_DIR/build/wasm" \
    -lmupdf -lmupdf-third \
    -s WASM=1 \
    -s MODULARIZE=1 \
    -s ALLOW_MEMORY_GROWTH=1 \
    -s MAXIMUM_MEMORY=2147483648 \
    -s FORCE_FILESYSTEM=1 \
    -s EXPORTED_FUNCTIONS="['_main', '_malloc', '_free']" \
    -s EXTRA_EXPORTED_RUNTIME_METHODS="['FS', 'ccall', 'cwrap', 'callMain']" \
    -o dist/pdf_engine.js

echo "Compilation successful. Target artifacts written to /dist (pdf_engine.js, pdf_engine.wasm)"
