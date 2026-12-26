// 32 ms packets. The audio graph's output remains silent.
class VoiceInput extends AudioWorkletProcessor {
 constructor(){
  super()
  this.buffer=new Float32Array(512)
  this.used=0
  this.port.onmessage=()=>{
   if(this.used)this.port.postMessage(this.buffer.slice(0,this.used))
   this.port.postMessage(null)
   this.done=true
  }
 }
 process(inputs){
  if(this.done)return false
  const data=inputs[0][0]
  if(data)for(const sample of data){
   this.buffer[this.used++]=sample
   if(this.used===512){
    this.port.postMessage(this.buffer,[this.buffer.buffer])
    this.buffer=new Float32Array(512)
    this.used=0
   }
  }
  return true
 }
}
registerProcessor('voice-input',VoiceInput)
