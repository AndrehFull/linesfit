import { Global, Module } from '@nestjs/common';
import { ObjectStorage } from './object-storage.js';
import { PhotosService } from './photos.service.js';

@Global()
@Module({ providers: [ObjectStorage, PhotosService], exports: [ObjectStorage, PhotosService] })
export class StorageModule {}
