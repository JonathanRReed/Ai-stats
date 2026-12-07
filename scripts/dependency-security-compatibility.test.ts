import {expect,test} from 'bun:test';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {gte}=require('semver');

const minimumVersions = {
 'postcss-selector-parser':'7.1.6',
 sharp:'0.35.5',
 'smol-toml':'1.9.1',
 'source-map-js':'1.2.2',
};
for(const [name,minimum] of Object.entries(minimumVersions)){
 test(name+' resolves at or above the reviewed security floor',()=>{
  expect(gte(require(name+'/package.json').version,minimum)).toBe(true);
 });
}
test('indexed source maps reject amplifying offsets but retain ordinary mappings',()=>{
 const {SourceMapConsumer}=require('source-map-js');
 const map={version:3,sources:['input.js'],names:[],mappings:'AAAA'};
 expect(()=>new SourceMapConsumer({version:3,sections:[{offset:{line:1e9,column:0},map}]})).toThrow();
 expect(()=>new SourceMapConsumer({version:3,sections:[{offset:{line:0,column:Infinity},map}]})).toThrow();
 const consumer=new SourceMapConsumer({version:3,sections:[{offset:{line:2,column:0},map}]});
 const mappings:unknown[]=[];consumer.eachMapping((mapping:unknown)=>mappings.push(mapping));
 expect(mappings).toEqual([{source:'input.js',generatedLine:3,generatedColumn:0,originalLine:1,originalColumn:0,name:null}]);
});
test('sharp loads the fixed librsvg',async()=>{
 const sharp=require('sharp');
 expect(gte(sharp.versions.rsvg,'2.63.2')).toBe(true);
});
