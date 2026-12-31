/**
 * Countries and large cities, which translators write in their own language ("Deutschland",
 * "Берлин"). Sources: the English short names of ISO 3166-1 with their common short forms, the
 * capitals of the UN member states, and cities of about two million people or more from the UN World
 * Urbanization Prospects. Written from those lists, not from any text the keep rule is scored on.
 */
export const PLACES: ReadonlySet<string> = new Set(
  `Afghanistan|Albania|Algeria|Andorra|Angola|Antigua|Barbuda|Argentina|Armenia|Australia|Austria|
Azerbaijan|Bahamas|Bahrain|Bangladesh|Barbados|Belarus|Belgium|Belize|Benin|Bhutan|Bolivia|Bosnia|
Herzegovina|Botswana|Brazil|Brunei|Bulgaria|Burkina Faso|Burundi|Cabo Verde|Cape Verde|Cambodia|
Cameroon|Canada|Central African Republic|Chad|Chile|China|Colombia|Comoros|Congo|Costa Rica|
Croatia|Cuba|Cyprus|Czechia|Czech Republic|Denmark|Djibouti|Dominica|Dominican Republic|Ecuador|
Egypt|El Salvador|Equatorial Guinea|Eritrea|Estonia|Eswatini|Ethiopia|Fiji|Finland|France|Gabon|
Gambia|Georgia|Germany|Ghana|Greece|Grenada|Guatemala|Guinea|Guinea-Bissau|Guyana|Haiti|Honduras|
Hungary|Iceland|India|Indonesia|Iran|Iraq|Ireland|Israel|Italy|Ivory Coast|Jamaica|Japan|Jordan|
Kazakhstan|Kenya|Kiribati|Korea|North Korea|South Korea|Kosovo|Kuwait|Kyrgyzstan|Laos|Latvia|
Lebanon|Lesotho|Liberia|Libya|Liechtenstein|Lithuania|Luxembourg|Madagascar|Malawi|Malaysia|
Maldives|Mali|Malta|Marshall Islands|Mauritania|Mauritius|Mexico|Micronesia|Moldova|Monaco|
Mongolia|Montenegro|Morocco|Mozambique|Myanmar|Burma|Namibia|Nauru|Nepal|Netherlands|Holland|
New Zealand|Nicaragua|Niger|Nigeria|North Macedonia|Macedonia|Norway|Oman|Pakistan|Palau|
Palestine|Panama|Papua New Guinea|Paraguay|Peru|Philippines|Poland|Portugal|Qatar|Romania|Russia|
Rwanda|Saint Lucia|Samoa|San Marino|Saudi Arabia|Senegal|Serbia|Seychelles|Sierra Leone|
Singapore|Slovakia|Slovenia|Solomon Islands|Somalia|South Africa|South Sudan|Spain|Sri Lanka|Sudan|
Suriname|Sweden|Switzerland|Syria|Taiwan|Tajikistan|Tanzania|Thailand|Timor-Leste|Togo|Tonga|
Trinidad|Tobago|Tunisia|Turkey|Türkiye|Turkmenistan|Tuvalu|Uganda|Ukraine|United Arab Emirates|
United Kingdom|Britain|Great Britain|England|Scotland|Wales|United States|America|Uruguay|
Uzbekistan|Vanuatu|Vatican|Venezuela|Vietnam|Yemen|Zambia|Zimbabwe|Europe|Asia|Africa|
North America|South America|Latin America|Oceania|Antarctica|Puerto Rico|Greenland|Hong Kong|
Macau|Macao|
Kabul|Tirana|Algiers|Luanda|Buenos Aires|Yerevan|Canberra|Vienna|Baku|Nassau|Manama|Dhaka|Minsk|
Brussels|Belmopan|Thimphu|La Paz|Sucre|Sarajevo|Gaborone|Brasília|Brasilia|Sofia|Ouagadougou|
Gitega|Phnom Penh|Yaoundé|Ottawa|Santiago|Beijing|Bogotá|Bogota|Kinshasa|Brazzaville|San José|
Zagreb|Havana|Nicosia|Prague|Copenhagen|Quito|Cairo|San Salvador|Tallinn|Addis Ababa|Helsinki|
Paris|Libreville|Tbilisi|Berlin|Accra|Athens|Guatemala City|Conakry|Port-au-Prince|Tegucigalpa|
Budapest|Reykjavik|Reykjavík|New Delhi|Delhi|Jakarta|Tehran|Baghdad|Dublin|Jerusalem|Rome|
Kingston|Tokyo|Amman|Astana|Nairobi|Pristina|Kuwait City|Bishkek|Vientiane|Riga|Beirut|Maseru|
Monrovia|Tripoli|Vaduz|Vilnius|Antananarivo|Lilongwe|Kuala Lumpur|Malé|Bamako|Valletta|
Nouakchott|Port Louis|Mexico City|Chisinau|Ulaanbaatar|Podgorica|Rabat|Maputo|Naypyidaw|Windhoek|
Kathmandu|Amsterdam|The Hague|Wellington|Managua|Niamey|Abuja|Pyongyang|Skopje|Oslo|Muscat|
Islamabad|Panama City|Port Moresby|Asunción|Lima|Manila|Warsaw|Lisbon|Doha|Bucharest|Moscow|
Kigali|Riyadh|Dakar|Belgrade|Freetown|Bratislava|Ljubljana|Mogadishu|Pretoria|Cape Town|Seoul|
Juba|Madrid|Colombo|Khartoum|Paramaribo|Stockholm|Bern|Damascus|Taipei|Dushanbe|Dodoma|Bangkok|
Lomé|Tunis|Ankara|Ashgabat|Kampala|Kyiv|Kiev|Abu Dhabi|London|Washington|Montevideo|Tashkent|
Caracas|Hanoi|Sanaa|Lusaka|Harare|
New York|Los Angeles|Chicago|Houston|Phoenix|Philadelphia|San Francisco|Miami|Dallas|Atlanta|
Boston|Seattle|Toronto|Montreal|Vancouver|São Paulo|Sao Paulo|Rio de Janeiro|Belo Horizonte|
Shanghai|Guangzhou|Shenzhen|Chongqing|Tianjin|Chengdu|Wuhan|Hangzhou|Nanjing|Xi'an|Osaka|Nagoya|
Yokohama|Mumbai|Bombay|Kolkata|Calcutta|Bangalore|Bengaluru|Chennai|Hyderabad|Ahmedabad|Pune|
Karachi|Lahore|Istanbul|Dubai|Jeddah|Alexandria|Lagos|Johannesburg|Casablanca|Busan|Saint Petersburg|
St Petersburg|Milan|Barcelona|Munich|Hamburg|Frankfurt|Cologne|Manchester|Birmingham|Sydney|
Melbourne|Brisbane|Perth|Ho Chi Minh City|Surabaya|Bandung|Medina|Mecca|Guadalajara|Monterrey|
Medellín|Medellin|Chittagong`
    .split(/\|\s*/)
    .map((place) => place.trim()),
);
