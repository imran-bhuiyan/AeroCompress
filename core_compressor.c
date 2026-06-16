#include <stdio.h>
#include <stdlib.h>
#include <string.h>

/* Include the structural headers for MuPDF Fitz engine mapping layer */
#include <mupdf/fitz.h>
#include <mupdf/pdf.h>

/**
 * AeroCompress - Core C Engine (MuPDF WebAssembly Pipeline)
 * Synchronous PDF image downsampler and dictionary optimizer.
 */
int main(int argc, char** argv) {
    printf("[WASM Core] AeroCompress C Engine Booted (MuPDF backend).\n");

    if (argc < 5) {
        fprintf(stderr, "[WASM Core] Error: Insufficient arguments.\n");
        fprintf(stderr, "[WASM Core] Usage: pdf_engine -r <dpi> <input_file> <output_file>\n");
        return 1;
    }

    const char* flag = argv[1];
    const char* dpi_str = argv[2];
    const char* input_path = argv[3];
    const char* output_path = argv[4];

    if (strcmp(flag, "-r") != 0) {
        fprintf(stderr, "[WASM Core] Error: Invalid flag option '%s'. Expected '-r'\n", flag);
        return 1;
    }

    int dpi = atoi(dpi_str);
    printf("[WASM Core] Target DPI configuration: %d\n", dpi);
    printf("[WASM Core] Ingress virtual file: %s\n", input_path);
    printf("[WASM Core] Egress virtual file: %s\n", output_path);

    fz_context *ctx = NULL;
    fz_document *doc = NULL;
    pdf_document *pdf = NULL;

    // 1. Initialize fitz context
    ctx = fz_new_context(NULL, NULL, FZ_STORE_UNLIMITED);
    if (!ctx) {
        fprintf(stderr, "[WASM Core] Error: Cannot initialize mupdf fitz context.\n");
        return 1;
    }

    // Register standard handlers (PDF, CBZ, EPUB, etc.)
    fz_register_document_handlers(ctx);

    // 2. Open document via fitz virtual filesystem path
    fz_try(ctx) {
        doc = fz_open_document(ctx, input_path);
        pdf = pdf_specifics(ctx, doc);
        if (!pdf) {
            fz_throw(ctx, FZ_ERROR_GENERIC, "Document is not a valid PDF file.");
        }
    }
    fz_catch(ctx) {
        fprintf(stderr, "[WASM Core] Error: Failed to load document. %s\n", fz_caught_message(ctx));
        fz_drop_context(ctx);
        return 1;
    }

    // 3. Core stream modification loop
    fz_try(ctx) {
        int num_objects = pdf_count_objects(ctx, pdf);
        printf("[WASM Core] Total PDF dictionary objects: %d\n", num_objects);

        // Traverse indirect dictionary objects
        for (int i = 1; i < num_objects; i++) {
            pdf_obj *obj = pdf_resolve_indirect(ctx, pdf_new_indirect(ctx, pdf, i, 0));
            
            if (pdf_is_dict(ctx, obj)) {
                pdf_obj *type = pdf_dict_get(ctx, obj, PDF_NAME_Type);
                pdf_obj *subtype = pdf_dict_get(ctx, obj, PDF_NAME_Subtype);

                // Look for image objects (/Type /XObject /Subtype /Image)
                if (pdf_name_eq(ctx, type, PDF_NAME_XObject) && pdf_name_eq(ctx, subtype, PDF_NAME_Image)) {
                    fz_image *img = pdf_load_image(ctx, pdf, i);
                    if (img) {
                        int w = img->w;
                        int h = img->h;

                        // Estimate maximum dimension limits based on requested DPI
                        // screen (72 DPI) -> max 800px
                        // ebook (150 DPI) -> max 1600px
                        // print (300 DPI) -> max 3200px
                        int max_dimension = (w > h) ? w : h;
                        int limit_dimension = 1600;
                        if (dpi <= 72) {
                            limit_dimension = 800;
                        } else if (dpi <= 150) {
                            limit_dimension = 1600;
                        } else {
                            limit_dimension = 3200;
                        }

                        // Check if downsampling is required
                        if (max_dimension > limit_dimension) {
                            float scale = (float)limit_dimension / max_dimension;
                            int new_w = (int)(w * scale);
                            int new_h = (int)(h * scale);

                            printf("[WASM Core] Downsampling image object %d: %dx%d -> %dx%d (Scale: %.2f)\n", 
                                   i, w, h, new_w, new_h, scale);

                            // Get underlying image data as a raw pixmap
                            fz_pixmap *pix = fz_get_pixmap_from_image(ctx, img, NULL, NULL, NULL, NULL);
                            if (pix) {
                                // Allocate a scaled target pixmap
                                fz_pixmap *scaled_pix = fz_new_pixmap(ctx, pix->colorspace, new_w, new_h, pix->seps, pix->alpha);
                                if (scaled_pix) {
                                    // Run bilinear/bicubic resizing
                                    fz_resize_pixmap(ctx, pix, scaled_pix);

                                    // Re-encode pixmap data as compressed DCT JPEG stream
                                    fz_buffer *jpeg_buf = fz_new_buffer_from_pixmap_as_jpeg(ctx, scaled_pix, 75);
                                    if (jpeg_buf) {
                                        // Update stream object inside PDF
                                        pdf_update_stream(ctx, pdf, obj, jpeg_buf, 0);

                                        // Update width/height metadata fields
                                        pdf_dict_put_int(ctx, obj, PDF_NAME_Width, new_w);
                                        pdf_dict_put_int(ctx, obj, PDF_NAME_Height, new_h);

                                        fz_drop_buffer(ctx, jpeg_buf);
                                    }
                                    fz_drop_pixmap(ctx, scaled_pix);
                                }
                                fz_drop_pixmap(ctx, pix);
                            }
                        }
                        fz_drop_image(ctx, img);
                    }
                }
            }
        }
    }
    fz_catch(ctx) {
        fprintf(stderr, "[WASM Core] Error during object processing: %s\n", fz_caught_message(ctx));
    }

    // 4. Egress Save - Write out compressed document with garbage collection (remove unused nodes)
    fz_try(ctx) {
        pdf_write_options opts = pdf_default_write_options;
        opts.do_clean = 1;
        opts.do_garbage = 3; // Max garbage collection level

        printf("[WASM Core] Rebuilding cross-reference tables and garbage collecting streams...\n");
        pdf_save_document(ctx, pdf, output_path, &opts);
    }
    fz_catch(ctx) {
        fprintf(stderr, "[WASM Core] Error saving document: %s\n", fz_caught_message(ctx));
    }

    // 5. Cleanups
    if (doc) {
        pdf_drop_document(ctx, pdf);
    }
    if (ctx) {
        fz_drop_context(ctx);
    }

    printf("[WASM Core] WebAssembly execution pipeline completed.\n");
    return 0;
}
