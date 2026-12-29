// Build-time only. macOS ships the ICU transliteration data used here.
import Foundation

func convert(_ source:String, _ name:String) -> String {
    guard let result = source.applyingTransform(StringTransform(name), reverse:false) else {
        fatalError("Missing transliteration \(name)")
    }
    return result
}

var buffer:[String]=[]
func flush() {
    if buffer.isEmpty { return }
    let group = buffer.joined(separator:"\n")
    let simplified = convert(group,"Traditional-Simplified")
    let traditional = convert(simplified,"Simplified-Traditional")
    let latin = convert(simplified,"Han-Latin; Latin-ASCII; Lower")
    let lines = [simplified,traditional,latin].map { $0.components(separatedBy:"\n") }
    for i in buffer.indices {
        print(lines[0][i]+"\t"+lines[1][i]+"\t"+lines[2][i])
    }
    buffer.removeAll(keepingCapacity:true)
}
while let s = readLine() {
    buffer.append(s)
    if buffer.count == 128 { flush() }
}
flush()
