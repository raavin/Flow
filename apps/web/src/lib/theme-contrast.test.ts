// @vitest-environment node
import {expect,it} from 'vitest'
import {readFileSync} from 'node:fs'
const css=readFileSync(new URL('../../../../packages/ui/src/theme.css',import.meta.url),'utf8')
const block=css.match(/\[data-theme="mono-dark"\] \{([^}]+)\}/)![1]
const colours=Object.fromEntries([...block.matchAll(/--color-([\w-]+):\s*(\d+)\s+(\d+)\s+(\d+);/g)].map(m=>[m[1],m.slice(2).map(Number)]))
function luminance(rgb:number[]){return rgb.map(n=>{const v=n/255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4}).reduce((total,n,i)=>total+n*[.2126,.7152,.0722][i],0)}
function contrast(a:string,b:string){const values=[luminance(colours[a]),luminance(colours[b])].sort((x,y)=>y-x);return (values[0]+.05)/(values[1]+.05)}
it.each(['surface','cloud','page-top'])('keeps normal and secondary text readable on %s',background=>{
 expect(contrast('ink',background)).toBeGreaterThanOrEqual(7)
 expect(contrast('muted',background)).toBeGreaterThanOrEqual(4.5)
 expect(contrast('subtle',background)).toBeGreaterThanOrEqual(4.5)
 for (const role of ['interactive','danger','info','warning','success']) expect(contrast(role,background)).toBeGreaterThanOrEqual(4.5)
})
it('keeps inverted actions and form boundaries readable',()=>{
 expect(contrast('on-accent','ink')).toBeGreaterThanOrEqual(7)
 expect(contrast('on-accent','accent-hover')).toBeGreaterThanOrEqual(7)
 expect(contrast('control-border','cloud')).toBeGreaterThanOrEqual(3)
})
it.each(['info','warning','success'])('keeps %s messages readable',role=>{
 expect(contrast(role,role+'-surface')).toBeGreaterThanOrEqual(4.5)
})
it('keeps selected controls readable on their tint',()=>{
 expect(contrast('interactive','info-surface')).toBeGreaterThanOrEqual(4.5)
})
it('uses readable semantic foregrounds in light Mono as well',()=>{
 const root=css.match(/:root \{([^}]+)\}/)![1]
 const mono=css.match(/:is\(\[data-theme="mono"\], \[data-theme="mono-dark"\]\) \{([^}]+)\}/)![1]
 const light=Object.fromEntries([...`${root}\n${mono}`.matchAll(/--color-([\w-]+):\s*(\d+)\s+(\d+)\s+(\d+);/g)].map(m=>[m[1],m.slice(2).map(Number)]))
 for(const role of ['interactive','danger','info','warning','success']) for(const background of ['surface','cloud','page-top']) {
  const values=[luminance(light[role]),luminance(light[background])].sort((x,y)=>y-x)
  expect((values[0]+.05)/(values[1]+.05),`${role} on ${background}`).toBeGreaterThanOrEqual(4.5)
 }
})
