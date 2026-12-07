#!/usr/bin/env python3
"""
Migration script to convert existing lat/lng coordinates to GeoJSON format
for MongoDB 2dsphere index support.

This migration:
1. Converts existing professional_profiles lat/lng to GeoJSON location field
2. Converts existing users lat/lng to GeoJSON location field
3. Sets default location_type and location_privacy for professionals
4. Keeps old lat/lng fields for backward compatibility

Run with: python -m migrations.migrate_locations

Environment variables required:
- MONGO_URL: MongoDB connection string
- DB_NAME: Database name
"""

import asyncio
import os
import logging
from pathlib import Path
from dotenv import load_dotenv
from motor.motor_asyncio import AsyncIOMotorClient

logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(levelname)s - %(message)s")
logger = logging.getLogger("migrate_locations")

ROOT = Path(__file__).parent.parent
load_dotenv(ROOT / ".env")

MONGO_URL = os.environ.get("MONGO_URL")
DB_NAME = os.environ.get("DB_NAME")

if not MONGO_URL or not DB_NAME:
    logger.error("MONGO_URL and DB_NAME environment variables are required")
    exit(1)


def to_geojson_point(lat: float, lng: float) -> dict:
    """Convert lat/lng to GeoJSON Point format."""
    return {"type": "Point", "coordinates": [lng, lat]}  # GeoJSON is [lng, lat]


async def migrate_professional_profiles(db) -> tuple[int, int]:
    """Migrate professional_profiles to GeoJSON format."""
    collection = db.professional_profiles
    migrated = 0
    skipped = 0

    # Find all professionals with lat/lng but no GeoJSON location
    cursor = collection.find({
        "lat": {"$exists": True, "$ne": None},
        "lng": {"$exists": True, "$ne": None},
        "$or": [
            {"location": {"$exists": False}},
            {"location": None}
        ]
    })

    async for pro in cursor:
        try:
            lat = pro.get("lat")
            lng = pro.get("lng")

            if lat is None or lng is None:
                skipped += 1
                continue

            update = {
                "location": to_geojson_point(lat, lng),
            }

            # Set defaults for new fields if not present
            if "location_type" not in pro or pro.get("location_type") is None:
                update["location_type"] = "business"
            if "location_privacy" not in pro or pro.get("location_privacy") is None:
                update["location_privacy"] = "exact"

            await collection.update_one(
                {"_id": pro["_id"]},
                {"$set": update}
            )
            migrated += 1

            if migrated % 100 == 0:
                logger.info(f"Migrated {migrated} professional profiles...")

        except Exception as e:
            logger.error(f"Error migrating professional {pro.get('id')}: {e}")
            skipped += 1

    return migrated, skipped


async def migrate_users(db) -> tuple[int, int]:
    """Migrate users to GeoJSON format."""
    collection = db.users
    migrated = 0
    skipped = 0

    # Find all users with lat/lng but no GeoJSON location
    cursor = collection.find({
        "lat": {"$exists": True, "$ne": None},
        "lng": {"$exists": True, "$ne": None},
        "$or": [
            {"location": {"$exists": False}},
            {"location": None}
        ]
    })

    async for user in cursor:
        try:
            lat = user.get("lat")
            lng = user.get("lng")

            if lat is None or lng is None:
                skipped += 1
                continue

            update = {
                "location": to_geojson_point(lat, lng),
            }

            # Set default location_preference if not present
            if "location_preference" not in user or user.get("location_preference") is None:
                update["location_preference"] = "manual"  # Existing coords are assumed manual

            await collection.update_one(
                {"_id": user["_id"]},
                {"$set": update}
            )
            migrated += 1

            if migrated % 100 == 0:
                logger.info(f"Migrated {migrated} users...")

        except Exception as e:
            logger.error(f"Error migrating user {user.get('id')}: {e}")
            skipped += 1

    return migrated, skipped


async def create_indexes(db):
    """Create 2dsphere indexes for geospatial queries."""
    logger.info("Creating 2dsphere indexes...")

    try:
        # Professional profiles
        await db.professional_profiles.create_index([("location", "2dsphere")], sparse=True)
        logger.info("Created index: professional_profiles.location (2dsphere)")

        # Compound index for category + location
        await db.professional_profiles.create_index(
            [("category_ids", 1), ("location", "2dsphere")],
            sparse=True
        )
        logger.info("Created index: professional_profiles.category_ids + location (compound)")

        # Users
        await db.users.create_index([("location", "2dsphere")], sparse=True)
        logger.info("Created index: users.location (2dsphere)")

    except Exception as e:
        logger.error(f"Error creating indexes: {e}")
        raise


async def run_migration():
    """Run the full migration."""
    logger.info(f"Connecting to MongoDB: {DB_NAME}")
    client = AsyncIOMotorClient(MONGO_URL)
    db = client[DB_NAME]

    try:
        # Test connection
        await db.command("ping")
        logger.info("Connected to MongoDB successfully")

        # Migrate professional profiles
        logger.info("Migrating professional profiles...")
        pro_migrated, pro_skipped = await migrate_professional_profiles(db)
        logger.info(f"Professional profiles: {pro_migrated} migrated, {pro_skipped} skipped")

        # Migrate users
        logger.info("Migrating users...")
        user_migrated, user_skipped = await migrate_users(db)
        logger.info(f"Users: {user_migrated} migrated, {user_skipped} skipped")

        # Create indexes
        await create_indexes(db)

        # Summary
        logger.info("=" * 50)
        logger.info("MIGRATION COMPLETE")
        logger.info(f"Professional profiles migrated: {pro_migrated}")
        logger.info(f"Users migrated: {user_migrated}")
        logger.info("2dsphere indexes created")
        logger.info("=" * 50)

    except Exception as e:
        logger.error(f"Migration failed: {e}")
        raise
    finally:
        client.close()


async def verify_migration():
    """Verify the migration was successful."""
    client = AsyncIOMotorClient(MONGO_URL)
    db = client[DB_NAME]

    try:
        # Check a sample professional
        sample_pro = await db.professional_profiles.find_one({"location": {"$exists": True, "$ne": None}})
        if sample_pro:
            logger.info(f"Sample professional location: {sample_pro.get('location')}")
            logger.info(f"  location_type: {sample_pro.get('location_type')}")
            logger.info(f"  location_privacy: {sample_pro.get('location_privacy')}")

        # Check indexes
        pro_indexes = await db.professional_profiles.index_information()
        logger.info(f"Professional profile indexes: {list(pro_indexes.keys())}")

        user_indexes = await db.users.index_information()
        logger.info(f"User indexes: {list(user_indexes.keys())}")

        # Test a geospatial query
        test_query = db.professional_profiles.aggregate([
            {
                "$geoNear": {
                    "near": {"type": "Point", "coordinates": [-84.5120, 39.1031]},
                    "distanceField": "distance_meters",
                    "maxDistance": 50000,
                    "spherical": True
                }
            },
            {"$limit": 1}
        ])
        results = await test_query.to_list(1)
        if results:
            logger.info(f"Test geospatial query found {len(results)} result(s)")
        else:
            logger.info("Test geospatial query returned no results (may be expected if no data)")

    finally:
        client.close()


if __name__ == "__main__":
    import sys

    if len(sys.argv) > 1 and sys.argv[1] == "--verify":
        asyncio.run(verify_migration())
    else:
        asyncio.run(run_migration())
