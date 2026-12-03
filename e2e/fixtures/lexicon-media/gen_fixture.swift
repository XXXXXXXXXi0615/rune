import AVFoundation
import CoreGraphics
import CoreText
import Foundation

// Local real-video fixture generator (no downloads, no ffmpeg).
// Usage: gen_fixture <outPath> <mp4|mov> <durationSeconds>
// Renders 640x360 @ 25fps H.264 with burned-in clock, progress bar, and cue text.
let args = CommandLine.arguments
guard args.count >= 4, let seconds = Int(args[3]), seconds > 0 else {
    FileHandle.standardError.write(Data("usage: gen_fixture <outPath> <mp4|mov> <durationSeconds>\n".utf8))
    exit(2)
}
let outPath = args[1]
let containerArg = args[2].lowercased()
guard let fileType: AVFileType = containerArg == "mp4" ? .mp4 : (containerArg == "mov" ? .mov : nil) else {
    FileHandle.standardError.write(Data("fileType must be mp4 or mov\n".utf8))
    exit(2)
}
let width = 640, height = 360, fps = 25

// Cue boundaries match lexicon-tide.vtt (0-3, 3-6, 6-8) for an 8s duration.
let cues: [(start: Double, end: Double, text: String)] = [
    (0, 3, "The tide rises slowly under a silver moon"),
    (3, 6, "Rune keeps every new word in a quiet ledger"),
    (6, Double(seconds), "A small light can change the whole night"),
]

func draw(_ s: String, size: CGFloat, rgb: (CGFloat, CGFloat, CGFloat), y: CGFloat, ctx: CGContext) {
    let attrs: [NSAttributedString.Key: Any] = [
        NSAttributedString.Key(kCTFontAttributeName as String): CTFontCreateWithName("HelveticaNeue" as CFString, size, nil),
        NSAttributedString.Key(kCTForegroundColorAttributeName as String): CGColor(red: rgb.0, green: rgb.1, blue: rgb.2, alpha: 1),
    ]
    let line = CTLineCreateWithAttributedString(NSAttributedString(string: s, attributes: attrs))
    let w = CGFloat(CTLineGetTypographicBounds(line, nil, nil, nil))
    ctx.saveGState()
    ctx.textMatrix = .identity
    ctx.translateBy(x: (CGFloat(width) - w) / 2, y: y)
    CTLineDraw(line, ctx)
    ctx.restoreGState()
}

try? FileManager.default.removeItem(atPath: outPath)
let writer = try AVAssetWriter(outputURL: URL(fileURLWithPath: outPath), fileType: fileType)
let input = AVAssetWriterInput(mediaType: .video, outputSettings: [
    AVVideoCodecKey: AVVideoCodecType.h264,
    AVVideoWidthKey: width,
    AVVideoHeightKey: height,
    AVVideoCompressionPropertiesKey: [AVVideoAverageBitRateKey: 1_200_000, AVVideoMaxKeyFrameIntervalKey: fps * 2],
])
input.expectsMediaDataInRealTime = false
let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: [
    kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
    kCVPixelBufferWidthKey as String: width,
    kCVPixelBufferHeightKey as String: height,
])
writer.add(input)
writer.startWriting()
writer.startSession(atSourceTime: .zero)

let ink: (CGFloat, CGFloat, CGFloat) = (0.86, 0.94, 1.0)
let dim: (CGFloat, CGFloat, CGFloat) = (0.45, 0.72, 0.82)

for frame in 0..<(fps * seconds) {
    let t = Double(frame) / Double(fps)
    while !input.isReadyForMoreMediaData { Thread.sleep(forTimeInterval: 0.005) }
    var pb: CVPixelBuffer?
    CVPixelBufferCreate(kCFAllocatorDefault, width, height, kCVPixelFormatType_32BGRA, nil, &pb)
    guard let buffer = pb else { continue }
    CVPixelBufferLockBaseAddress(buffer, [])
    let ctx = CGContext(data: CVPixelBufferGetBaseAddress(buffer), width: width, height: height,
                        bitsPerComponent: 8, bytesPerRow: CVPixelBufferGetBytesPerRow(buffer),
                        space: CGColorSpaceCreateDeviceRGB(),
                        bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue)!
    ctx.setFillColor(CGColor(red: 0.03, green: 0.09, blue: 0.15, alpha: 1))
    ctx.fill(CGRect(x: 0, y: 0, width: CGFloat(width), height: CGFloat(height)))
    ctx.setFillColor(CGColor(red: 0.05, green: 0.14, blue: 0.20, alpha: 0.85))
    ctx.fill(CGRect(x: 0, y: 0, width: CGFloat(width), height: CGFloat(height) / 2))

    // Moving tide line + burned clock prove that frames really advance.
    ctx.setStrokeColor(CGColor(red: dim.0, green: dim.1, blue: dim.2, alpha: 1))
    ctx.setLineWidth(2)
    ctx.beginPath()
    for x in 0...(width / 4) {
        let px = CGFloat(x) * 4
        let py = CGFloat(90 + sin(Double(px) / 60 + t * 1.6) * 22)
        if x == 0 { ctx.move(to: CGPoint(x: px, y: py)) } else { ctx.addLine(to: CGPoint(x: px, y: py)) }
    }
    ctx.strokePath()

    let cue = cues.first { t >= $0.start && t < $0.end } ?? cues[cues.count - 1]
    draw(String(format: "%02d:%02d", Int(t) / 60, Int(t) % 60), size: 20, rgb: dim, y: CGFloat(height - 50), ctx: ctx)
    draw(cue.text, size: 26, rgb: ink, y: CGFloat(height - 150), ctx: ctx)
    ctx.setFillColor(CGColor(red: ink.0, green: ink.1, blue: ink.2, alpha: 1))
    ctx.fill(CGRect(x: 60, y: 40, width: CGFloat(t / Double(seconds)) * CGFloat(width - 120), height: 4))
    CVPixelBufferUnlockBaseAddress(buffer, [])
    adaptor.append(buffer, withPresentationTime: CMTimeMakeWithSeconds(t, preferredTimescale: 600))
}
input.markAsFinished()
writer.endSession(atSourceTime: CMTimeMakeWithSeconds(Double(seconds), preferredTimescale: 600))
writer.finishWriting {}
while writer.status == .writing { RunLoop.main.run(until: Date().addingTimeInterval(0.1)) }
print(writer.status == .completed ? "OK \(outPath)" : "FAIL \(String(describing: writer.error))")
exit(writer.status == .completed ? 0 : 1)
