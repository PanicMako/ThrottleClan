import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcrypt';

const prisma = new PrismaClient();

async function main() {
  // Clean up existing data
  await prisma.groupMember.deleteMany({});
  await prisma.post.deleteMany({});
  await prisma.group.deleteMany({});
  await prisma.user.deleteMany({});

  const passwordHash = await bcrypt.hash('password123', 10);

  // Create Users
  const user1 = await prisma.user.create({
    data: { name: 'RiderX', email: 'riderx@example.com', passwordHash }
  });

  const user2 = await prisma.user.create({
    data: { name: 'MotoNomad', email: 'nomad@example.com', passwordHash }
  });

  // Create Groups
  const group1 = await prisma.group.create({
    data: {
      name: 'Delhi Weekend Riders',
      description: 'Weekly rides around Delhi NCR',
      members: {
        create: [
          { userId: user1.id, role: 'admin' },
          { userId: user2.id, role: 'member' }
        ]
      }
    }
  });

  const group2 = await prisma.group.create({
    data: {
      name: 'Himalayan Explorers',
      description: 'Long distance touring in the Himalayas',
      members: {
        create: [
          { userId: user2.id, role: 'admin' }
        ]
      }
    }
  });

  // Create Posts
  await prisma.post.create({
    data: {
      userId: user1.id,
      groupId: group1.id,
      content: 'Best route to Spiti Valley?'
    }
  });

  await prisma.post.create({
    data: {
      userId: user2.id,
      groupId: group1.id,
      content: 'Gear check for monsoon rides. Any tips?'
    }
  });

  await prisma.post.create({
    data: {
      userId: user2.id,
      groupId: group2.id,
      content: 'Planning a trip to Leh next month. Who is in?'
    }
  });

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
