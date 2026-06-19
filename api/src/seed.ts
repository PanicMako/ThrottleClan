import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcrypt';

const prisma = new PrismaClient();

async function main() {
  await prisma.rideTracking.deleteMany();
  await prisma.rideParticipant.deleteMany();
  await prisma.comment.deleteMany();
  await prisma.post.deleteMany();
  await prisma.ride.deleteMany();
  await prisma.checklist.deleteMany();
  await prisma.waypoint.deleteMany();
  await prisma.trip.deleteMany();
  await prisma.communityMember.deleteMany();
  await prisma.community.deleteMany();
  await prisma.countryInfo.deleteMany();
  await prisma.user.deleteMany();

  const passwordHash = await bcrypt.hash('password123', 10);

  const riderX = await prisma.user.create({
    data: { name: 'RiderX', email: 'riderx@example.com', passwordHash },
  });

  const motoNomad = await prisma.user.create({
    data: { name: 'MotoNomad', email: 'nomad@example.com', passwordHash },
  });

  const delhiRiders = await prisma.community.create({
    data: {
      name: 'Delhi Weekend Riders',
      description: 'A community for motorcycle enthusiasts in Delhi NCR. Weekly rides, gear discussions, and group trips.',
      privacy: 'public',
      members: {
        create: [
          { userId: riderX.id, role: 'admin' },
          { userId: motoNomad.id, role: 'member' },
        ],
      },
    },
  });

  const himalayanExplorers = await prisma.community.create({
    data: {
      name: 'Himalayan Explorers',
      description: 'For those who love long-distance touring in the Himalayas. Share routes, tips, and plan expeditions.',
      privacy: 'public',
      members: {
        create: [{ userId: riderX.id, role: 'admin' }],
      },
    },
  });

  const trackDayEnthusiasts = await prisma.community.create({
    data: {
      name: 'Track Day Enthusiasts',
      description: 'Track days, racing tips, and performance modifications. For speed lovers.',
      privacy: 'public',
      members: {
        create: [{ userId: riderX.id, role: 'admin' }],
      },
    },
  });

  await prisma.post.create({
    data: {
      userId: riderX.id,
      communityId: delhiRiders.id,
      title: 'Route Recommendation',
      content: 'What is the best route to Spiti Valley from Manali? I am planning a trip next month.',
    },
  });

  await prisma.post.create({
    data: {
      userId: motoNomad.id,
      communityId: delhiRiders.id,
      title: 'Monsoon Riding Tips',
      content: 'Gear check for monsoon rides. Any tips on what to carry? I am thinking of getting a good rainsuit.',
    },
  });

  await prisma.post.create({
    data: {
      userId: riderX.id,
      communityId: himalayanExplorers.id,
      title: 'Leh Trip Planning',
      content: 'Planning a trip to Leh next month. Who is in? We can coordinate the dates.',
    },
  });

  await prisma.post.create({
    data: {
      userId: riderX.id,
      communityId: trackDayEnthusiasts.id,
      title: 'Buddh Track Day',
      content: 'Anyone up for a track day at Buddh International Circuit this weekend?',
    },
  });

  await prisma.ride.create({
    data: {
      title: 'Weekend Ride to Manali',
      description: 'A scenic weekend ride from Delhi to Manali covering beautiful mountain roads.',
      startLocation: 'Delhi',
      endLocation: 'Manali',
      dateTime: new Date('2024-06-20T06:00:00Z'),
      maxRiders: 10,
      difficulty: 'Intermediate',
      routeData: JSON.stringify({ distance: '540 km', estimatedTime: '12 hours' }),
      creatorId: riderX.id,
      communityId: delhiRiders.id,
      participants: {
        create: [
          { userId: riderX.id, status: 'going' },
          { userId: motoNomad.id, status: 'going' },
        ],
      },
    },
  });

  await prisma.ride.create({
    data: {
      title: 'Himalayan Circuit',
      description: 'A 10-day expedition covering key passes in the Himalayas.',
      startLocation: 'Shimla',
      endLocation: 'Leh',
      dateTime: new Date('2024-07-15T05:00:00Z'),
      maxRiders: 8,
      difficulty: 'Advanced',
      routeData: JSON.stringify({ distance: '1200 km', estimatedTime: '10 days' }),
      creatorId: riderX.id,
      communityId: himalayanExplorers.id,
      participants: {
        create: [{ userId: riderX.id, status: 'going' }],
      },
    },
  });

  await prisma.trip.create({
    data: {
      title: 'Leh-Ladakh Adventure',
      description: 'An epic motorcycle trip through the highest motorable passes.',
      profileType: 'touring',
      routeData: JSON.stringify({
        start: { lat: 28.6139, lon: 77.209 },
        end: { lat: 34.1526, lon: 77.5771 },
      }),
      distance: '1200 km',
      duration: '10 days',
      countries: JSON.stringify(['India']),
      userId: riderX.id,
      waypoints: {
        create: [
          { index: 0, lat: 28.6139, lon: 77.209, name: 'Delhi', type: 'start' },
          { index: 1, lat: 31.1048, lon: 77.1734, name: 'Shimla', type: 'stop' },
          { index: 2, lat: 32.2432, lon: 77.1892, name: 'Manali', type: 'stop' },
          { index: 3, lat: 34.1526, lon: 77.5771, name: 'Leh', type: 'end' },
        ],
      },
      checklists: {
        create: [
          { category: 'Documents', items: JSON.stringify(['Driving License', 'RC Book', 'Insurance Paper', 'ID Proof']) },
          { category: 'Gear', items: JSON.stringify(['Helmet', 'Riding Jacket', 'Gloves', 'Knee Guards', 'Rain Suit']) },
        ],
      },
    },
  });

  const countriesData = [
    { countryCode: 'IN', countryName: 'India', continent: 'Asia', requiredDocs: 'International Driving Permit (IDP) recommended along with original driving license. Vehicle import permit required for foreign-registered vehicles.', visaInfo: 'Most nationalities require a visa. e-Visa available for many countries. Tourist visa typically valid for 30-90 days.', ridingLaws: 'Left-hand traffic. Helmets mandatory for both rider and pillion. Speed limits: 50 km/h in cities, 80-100 km/h on highways.', emergencyNumbers: 'Police: 100, Ambulance: 102, Highway Helpline: 1033', roadConditions: 'Varies widely from excellent highways to challenging mountain roads. Many roads in Himalayas are narrow with sharp curves.' },
    { countryCode: 'NP', countryName: 'Nepal', continent: 'Asia', requiredDocs: 'International Driving Permit (IDP) required. Vehicle must have a Carnet de Passage if bringing your own bike.', visaInfo: 'Visa on arrival for most nationalities. Typical tourist visa: $30 for 15 days, $50 for 30 days. Multiple entry available.', ridingLaws: 'Left-hand traffic. Helmets mandatory. Speed limits: 40 km/h in cities, 60 km/h on highways.', emergencyNumbers: 'Police: 100, Ambulance: 102, Tourism Police: 1144', roadConditions: 'Mountain roads can be challenging with frequent landslides during monsoon. Major highways are generally paved but narrow.' },
    { countryCode: 'TH', countryName: 'Thailand', continent: 'Asia', requiredDocs: 'International Driving Permit (IDP) required. Original driving license must be carried at all times. Motorcycle endorsement on license needed for bikes over 400cc.', visaInfo: 'Visa exemption for many countries (30 days). Tourist visa (60 days) available for longer stays. Extensions possible.', ridingLaws: 'Left-hand traffic. Helmets mandatory. Lane filtering is common. Speed limits: 60 km/h in cities, 90 km/h on highways.', emergencyNumbers: 'Police: 191, Ambulance: 1669, Tourist Police: 1155', roadConditions: 'Generally good paved roads. Rural roads may be poorly lit. Wet season (June-October) brings slippery conditions.' },
    { countryCode: 'VN', countryName: 'Vietnam', continent: 'Asia', requiredDocs: 'International Driving Permit (IDP) not officially recognized. You may need a Vietnamese driving license for long-term stays. Temporary permit available for tourists.', visaInfo: 'e-Visa available for many countries (30 days single entry). Visa exemption for some ASEAN countries. Extensions possible through agents.', ridingLaws: 'Right-hand traffic. Helmets mandatory. Speed limits: 40-60 km/h in cities, 60-80 km/h on highways. Horn use is common and expected.', emergencyNumbers: 'Police: 113, Ambulance: 115, Fire: 114', roadConditions: 'Diverse conditions from smooth highways to rough rural roads. Traffic can be chaotic in cities. Ha Giang loop is popular but challenging.' },
  ];

  for (const c of countriesData) {
    await prisma.countryInfo.create({ data: c });
  }

  console.log('Seed data created successfully!');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
