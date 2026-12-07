import { calculateIndicatorResultsForProfiles, type IndicatorProfileForResults, type ResultRecord, type IndicatorResult, type ObservationSum } from './quality-results-engine.ts'
import { enteredQualityRows } from './entered-quality-data.ts'
export type QualityComputeRequest={profiles:IndicatorProfileForResults[];rows:ResultRecord[];year:number;formal:boolean}
export type QualityComputed={operational:IndicatorResult[];formal:IndicatorResult[]}
export function computeQualityResults(request:QualityComputeRequest,sum?:ObservationSum):QualityComputed{
  const {profiles,rows,year,formal}=request
  return {
    operational:calculateIndicatorResultsForProfiles(profiles,enteredQualityRows(rows),year,true,sum),
    formal:formal?calculateIndicatorResultsForProfiles(profiles,rows,year,false,sum):[],
  }
}
