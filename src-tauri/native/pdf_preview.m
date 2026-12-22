// The system PDF renderer receives bytes, never a file path.
#import <AppKit/AppKit.h>
#import <PDFKit/PDFKit.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

int stillbox_pdf_page(const uint8_t *input, size_t length, const uint8_t *password,
                      size_t password_length, uint32_t page_index, uint32_t pixels,
                      uint32_t *page_count, uint8_t **output, size_t *output_length) {
    @autoreleasepool {
        @try {
            NSData *data = [NSData dataWithBytesNoCopy:(void *)input length:length freeWhenDone:NO];
            PDFDocument *document = [[PDFDocument alloc] initWithData:data];
            if (document == nil) return 3;
            if (document.isLocked) {
                if (password == NULL) return 1;
                NSString *phrase = [[NSString alloc] initWithBytes:password length:password_length encoding:NSUTF8StringEncoding];
                if (phrase == nil || ![document unlockWithPassword:phrase]) return 2;
            }
            NSUInteger count = document.pageCount;
            if (count == 0 || count > UINT32_MAX || page_index >= count) return 3;
            PDFPage *page = [document pageAtIndex:page_index];
            NSRect bounds = [page boundsForBox:kPDFDisplayBoxCropBox];
            CGFloat longest = MAX(bounds.size.width, bounds.size.height);
            if (!(longest > 0) || !isfinite(longest)) return 3;
            NSSize target = NSMakeSize(MAX(1, bounds.size.width * pixels / longest),
                                       MAX(1, bounds.size.height * pixels / longest));
            NSImage *image = [page thumbnailOfSize:target forBox:kPDFDisplayBoxCropBox];
            CGImageRef rendered = [image CGImageForProposedRect:NULL context:nil hints:nil];
            if (rendered == NULL) return 3;
            NSBitmapImageRep *bitmap = [[NSBitmapImageRep alloc] initWithCGImage:rendered];
            NSData *encoded = [bitmap representationUsingType:NSBitmapImageFileTypePNG properties:@{}];
            if (encoded.length == 0 || encoded.length > 20 * 1024 * 1024) return 3;
            uint8_t *bytes = malloc(encoded.length);
            if (bytes == NULL) return 3;
            memcpy(bytes, encoded.bytes, encoded.length);
            *page_count = (uint32_t)count;
            *output_length = encoded.length;
            *output = bytes;
            return 0;
        } @catch (NSException *error) {
            return 3;
        }
    }
}

void stillbox_pdf_free(uint8_t *bytes, size_t length) {
    if (bytes != NULL) {
        volatile uint8_t *cursor = bytes;
        while (length-- > 0) *cursor++ = 0;
        free(bytes);
    }
}
