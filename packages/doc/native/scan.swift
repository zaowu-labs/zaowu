// A single in-memory request. Never interpret a document name as an argument.
import Foundation
import CoreGraphics
import ImageIO
import Vision

struct Box: Encodable {
    let text: String
    let confidence: Float
    let x, y, width, height: CGFloat
}
struct Page: Encodable {
    let page: Int
    let boxes: [Box]
}
struct Result: Encodable {
    let total: Int
    let pages: [Page]
}
func stop(_ code: Int32) -> Never { exit(code) }
let input = FileHandle.standardInput.readDataToEndOfFile() as CFData
guard CommandLine.arguments.count == 4 else { stop(2) }
let first = Int(CommandLine.arguments[2]) ?? 0
let last = Int(CommandLine.arguments[3]) ?? 0
let pdf = CommandLine.arguments[1] == "pdf"
let provider = CGDataProvider(data: input)
let document = pdf ? provider.flatMap { CGPDFDocument($0) } : nil
if pdf && (document == nil || document!.isEncrypted && !document!.isUnlocked) { stop(3) }
let total = document?.numberOfPages ?? 1
let end = last == 0 ? total : last
guard first >= 1 && end >= first && end <= total && end - first < 12 else { stop(4) }

func raster(_ number: Int) -> CGImage {
    let maxDimension: CGFloat = 2600
    if let pdf = document {
        guard let page = pdf.page(at: number) else { stop(3) }
        let bounds = page.getBoxRect(.cropBox)
        let scale = maxDimension / max(bounds.width, bounds.height)
        guard scale.isFinite && scale > 0 && bounds.width > 0 && bounds.height > 0 else { stop(3) }
        let sideways = abs(page.rotationAngle) % 180 == 90
        let width = Int(ceil((sideways ? bounds.height : bounds.width) * scale))
        let height = Int(ceil((sideways ? bounds.width : bounds.height) * scale))
        guard let ctx = CGContext(data: nil, width: width, height: height, bitsPerComponent: 8,
            bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { stop(3) }
        let area = CGRect(x: 0, y: 0, width: width, height: height)
        ctx.setFillColor(CGColor(gray: 1, alpha: 1))
        ctx.fill(area)
        // Core Graphics may center a smaller page without enlarging it.
        // Scale the canvas explicitly so small print retains its resolution.
        ctx.scaleBy(x: scale, y: scale)
        let target = CGRect(x: 0, y: 0, width: sideways ? bounds.height : bounds.width,
                            height: sideways ? bounds.width : bounds.height)
        ctx.concatenate(page.getDrawingTransform(.cropBox, rect: target, rotate: 0, preserveAspectRatio: true))
        ctx.drawPDFPage(page)
        guard let image = ctx.makeImage() else { stop(3) }
        return image
    }
    let options = [kCGImageSourceCreateThumbnailFromImageAlways: true,
                   kCGImageSourceCreateThumbnailWithTransform: true,
                   kCGImageSourceThumbnailMaxPixelSize: maxDimension] as CFDictionary
    guard let source = CGImageSourceCreateWithData(input, nil),
          let type = CGImageSourceGetType(source) as String?,
          type == "public.png" || type == "public.jpeg",
          let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options) else { stop(3) }
    return image
}

var pages: [Page] = []
for number in first...end {
    autoreleasepool {
        let request = VNRecognizeTextRequest()
        request.recognitionLevel = .accurate
        request.usesLanguageCorrection = false
        request.recognitionLanguages = ["zh-Hans", "zh-Hant", "en-US"]
        let handler = VNImageRequestHandler(cgImage: raster(number), options: [:])
        do { try handler.perform([request]) } catch { stop(5) }
        let boxes = (request.results ?? []).compactMap { obs -> Box? in
            guard let candidate = obs.topCandidates(1).first else { return nil }
            let b = obs.boundingBox
            return Box(text: candidate.string, confidence: candidate.confidence,
                       x: b.minX, y: 1 - b.maxY, width: b.width, height: b.height)
        }
        if boxes.count > 3000 { stop(6) }
        pages.append(Page(page: number, boxes: boxes))
    }
}
let json = try JSONEncoder().encode(Result(total: total, pages: pages))
FileHandle.standardOutput.write(json)
