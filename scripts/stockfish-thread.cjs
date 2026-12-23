// The distribution exposes a CommonJS factory in Node and a Web Worker in
// browsers. Keep WASM in this process so stopping the job also stops the engine.
const { parentPort } = require('node:worker_threads')
const engine = require('../public/stockfish/stockfish-19-lite-single.js')()
engine.listener = line => parentPort.postMessage(line)
parentPort.on('message', command => engine.processCommand(command))
