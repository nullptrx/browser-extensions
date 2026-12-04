import Foundation
import CoreImage
// Reads QR codes with Apple's detector: an independent check of codes this project generates.
let detector = CIDetector(ofType: CIDetectorTypeQRCode, context: nil, options: [CIDetectorAccuracy: CIDetectorAccuracyHigh])!
for path in CommandLine.arguments.dropFirst() {
  guard let image = CIImage(contentsOf: URL(fileURLWithPath: path)) else { print(path, "-> cannot open"); continue }
  let found = detector.features(in: image).compactMap { ($0 as? CIQRCodeFeature)?.messageString }
  print((path as NSString).lastPathComponent, "->", found.isEmpty ? "NOTHING" : found.joined(separator: " | "))
}
