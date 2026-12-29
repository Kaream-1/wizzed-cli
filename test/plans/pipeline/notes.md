# Notes on the weather data

- We are three people at a nature reserve. 24 stations measure temperature and rain every ten minutes. Each station puts one CSV file per day on our file server, at night.
- Every morning somebody copies this into one big table by hand. That takes an hour, and mistakes happen.
- We want: one table with all stations, new every morning at 7. An analyst, Oda, works on it with Python.
- A station that sent nothing has to be named. We noticed one only after three weeks.
- Values that cannot be true (60 degrees) must not simply disappear. Oda decides what happens to them.
- The raw files stay for ever, as they are. The university may ask for them.
- It runs on our own small Linux server. No cloud.
- Sometimes a station sends a corrected file days later. Then the correction counts.
- Later we would like the monthly report for the ministry from it: average temperature and sum of rain for each station.
