/** The words and numbers of an axis in Explore: chart-axis.ts, plus the one axis that is a time. */
import * as plain from './chart-axis';
import {isMajorTime,isTimeLabel,timeTick} from './compare-task-time';
import {taskTime} from './task-format';
export {fittingTicks,type FitTick} from './chart-axis';

export const axisWords=(label:string):plain.AxisWords=>isTimeLabel(label)?{title:'Time per task',short:'Time',dollars:false}:plain.axisWords(label);
export const axisValue=(value:number,label:string):string=>isTimeLabel(label)?taskTime(value)!:plain.axisValue(value,label);
export const exactValue=(value:number,label:string):string=>isTimeLabel(label)?taskTime(value)!:plain.exactValue(value,label);
export const axisTick=(value:number,label:string):string=>isTimeLabel(label)?timeTick(value):plain.axisTick(value,label);
export const tickTier=(value:number,log:boolean,label:string):0|1=>isTimeLabel(label)&&log?isMajorTime(value)?0:1:plain.tickTier(value,log);
