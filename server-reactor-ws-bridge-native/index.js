const { decodeRequestFrame, decodeResponseFrame, encodeRequestFrame, encodeResponseFrame, binEncode, binDecode } = require('./server-reactor-ws-bridge-native.linux-x64-gnu.node')

module.exports = {
  decodeRequestFrame,
  decodeResponseFrame,
  encodeRequestFrame,
  encodeResponseFrame,
  binEncode,
  binDecode,
}
