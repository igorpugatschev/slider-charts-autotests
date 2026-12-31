/** ZIP операции выполняются через асинхронные API fflate. */
import { unzip, zip, type AsyncZippable, type AsyncZipOptions, type Unzipped } from "fflate";

export async function unzipArchive(data: Uint8Array): Promise<Unzipped> {
  return await new Promise((resolve, reject) => {
    unzip(data, (error, result) => error ? reject(error) : resolve(result));
  });
}

export async function zipArchive(
  data: AsyncZippable,
  options: AsyncZipOptions = {}
): Promise<Uint8Array> {
  return await new Promise((resolve, reject) => {
    zip(data, options, (error, result) => error ? reject(error) : resolve(result));
  });
}
