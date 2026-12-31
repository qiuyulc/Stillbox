// Decode from verified bytes only. ImageIO downsamples before crossing the IPC boundary.
#import <Foundation/Foundation.h>
#import <ImageIO/ImageIO.h>

size_t stillbox_photo_thumbnail(const uint8_t *input, size_t length, uint8_t *output, size_t capacity) {
    @autoreleasepool {
        @try {
            NSData *data = [NSData dataWithBytesNoCopy:(void *)input length:length freeWhenDone:NO];
            NSDictionary *options = @{
                (__bridge NSString *)kCGImageSourceShouldCache: @NO,
                (__bridge NSString *)kCGImageSourceCreateThumbnailFromImageAlways: @YES,
                (__bridge NSString *)kCGImageSourceCreateThumbnailWithTransform: @YES,
                (__bridge NSString *)kCGImageSourceThumbnailMaxPixelSize: @320
            };
            CGImageSourceRef source = CGImageSourceCreateWithData((__bridge CFDataRef)data,
                                                                  (__bridge CFDictionaryRef)options);
            if (!source) return 0;
            NSString *type = (__bridge NSString *)CGImageSourceGetType(source);
            CGImageRef image = NULL;
            if (type && [@[@"public.jpeg", @"public.png", @"org.webmproject.webp", @"public.avif"] containsObject:type]) {
                image = CGImageSourceCreateThumbnailAtIndex(source, 0, (__bridge CFDictionaryRef)options);
            }
            CFRelease(source);
            if (!image) return 0;
            NSMutableData *png = [NSMutableData data];
            CGImageDestinationRef dest = CGImageDestinationCreateWithData((__bridge CFMutableDataRef)png,
                                                                           CFSTR("public.png"), 1, NULL);
            if (dest) CGImageDestinationAddImage(dest, image, NULL);
            CGImageRelease(image);
            if (!dest) return 0;
            BOOL encoded = CGImageDestinationFinalize(dest);
            CFRelease(dest);
            if (!encoded || !png.length || png.length > capacity) return 0;
            memcpy(output, png.bytes, png.length);
            return png.length;
        } @catch (NSException *exception) {
            return 0;
        }
    }
}
