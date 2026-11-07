import { Encoder, Profile, Utils } from '@garmin/fitsdk';
import E from '../runengine.js';
import assert from 'assert';
// FIT activity via Garmin SDK encoder
const enc = new Encoder();
const start = new Date('2026-09-20T07:00:00Z');
enc.onMesg(Profile.MesgNum.FILE_ID, { type: 'activity', manufacturer: 'garmin', product: 1, timeCreated: start, serialNumber: 1234 });
enc.onMesg(Profile.MesgNum.LAP, { messageIndex: 0, timestamp: new Date(start.getTime()+3000e3), startTime: start, totalElapsedTime: 3000, totalTimerTime: 2950, totalDistance: 10000, avgHeartRate: 150 });
enc.onMesg(Profile.MesgNum.SESSION, { messageIndex: 0, timestamp: new Date(start.getTime()+3000e3), startTime: start, sport: 'running', totalElapsedTime: 3000, totalTimerTime: 2950, totalDistance: 10000, avgHeartRate: 150, maxHeartRate: 172, enhancedAvgSpeed: 3.39 });
const bytes = enc.close();
const r = E.decodeFitActivity(bytes);
console.log(r.activity);
assert.equal(r.activity.sport, 'run'); assert.equal(Math.round(r.activity.distance), 10000); assert.equal(Math.round(r.activity.duration), 2950); assert.equal(r.activity.hr, 150);
// Strava CSV
const strava = `Activity ID,Activity Date,Activity Name,Activity Type,Activity Description,Elapsed Time,Distance,Max Heart Rate,Relative Effort,Commute,Activity Private Note,Activity Gear,Filename,Athlete Weight,Bike Weight,Elapsed Time,Moving Time,Distance,Max Speed,Average Speed,Elevation Gain,Elevation Loss,Elevation Low,Elevation High,Max Grade,Average Grade,Average Positive Grade,Average Negative Grade,Max Cadence,Average Cadence,Max Heart Rate,Average Heart Rate,Max Watts,Average Watts,Calories,Max Temperature,Average Temperature,Relative Effort,Total Work,Number of Runs,Uphill Time,Downhill Time,Other Time,Perceived Exertion,Type,Start Time,Weighted Average Power,Power Count,Prefer Perceived Exertion,Perceived Relative Effort,Commute,Total Weight Lifted,From Upload,Grade Adjusted Distance,Weather Observation Time,Weather Condition,Temperature,Apparent Temperature,Dewpoint,Humidity,Weather Pressure,Wind Speed,Wind Gust,Wind Bearing,Precipitation Intensity,Sunrise Time,Sunset Time,Moon Phase,Bike,Gear,Precipitation Probability,Precipitation Type,Cloud Cover,Weather Visibility,UV Index,Weather Ozone,Jump Count,Total Grit,Average Flow,Flagged,Average Elapsed Speed,Dirt Distance,Newly Explored Distance,Newly Explored Dirt Distance,Activity Count,Total Steps,Carbon Saved,Pool Length,Training Load,Intensity,Average Grade Adjusted Pace,Timer Time,Total Cycles,Media,Workout Type
123,"Sep 14, 2026, 7:02:11 AM",Berlin Marathon,Run,,11800,"42.44",180,,false,,,,,,11800,11670,42440.0,5.2,3.6,120,120,30,60,,,,,,,,163,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,1
124,"Sep 16, 2026, 6:30:00 PM",Radtour,Ride,,3600,"30.1",150,,false,,,,,,3600,3500,30100.0,,,,,,,,,,,,,,120,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,`;
const s = E.importCsv(strava);
console.log(s.format, s.activities);
assert.equal(s.format, 'Strava'); assert.equal(s.activities[0].distance, 42440); assert.equal(s.activities[0].race, true); assert.equal(s.activities[1].sport, 'bike');
const garmin = `Activity Type,Date,Favorite,Title,Distance,Calories,Time,Avg HR,Max HR,Aerobic TE,Avg Run Cadence,Max Run Cadence,Avg Pace,Best Pace
Running,2026-09-20 07:00:12,false,"Duisburg Laufen",12.05,800,01:02:10,148,165,3.1,170,180,5:09,4:30
Treadmill Running,2026-09-21 18:00:00,false,"Laufband",8,500,00:44:00.5,140,150,2.5,168,175,5:30,5:00`;
const g = E.importCsv(garmin);
console.log(g.format, g.activities);
assert.equal(g.activities.length, 2); assert.equal(g.activities[0].duration, 3730);
const gpx = `<gpx><trk><name>Morgenlauf</name><type>running</type><trkseg><trkpt lat="51.43" lon="6.76"><time>2026-09-22T06:00:00Z</time><extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>140</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions></trkpt><trkpt lat="51.44" lon="6.76"><time>2026-09-22T06:05:30Z</time><extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>150</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions></trkpt></trkseg></trk></gpx>`;
console.log(E.importGpx(gpx));
// DSL
assert.equal(E.validateDsl('WU 15min Z2; 5x(1000m Z5, 2min Z1); CD 10min Z1'), null);
assert.ok(E.validateDsl('WU 15 Z2'));
console.log(E.parseWorkout('RUN 40min 5:10-5:30; 3x(1:30min Z5, 90s Z1); RUN lap Z1'));
console.log('ALL OK');
